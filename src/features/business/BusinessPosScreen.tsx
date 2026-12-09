import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

type Product = { _id: string; name: string; sku?: string; barcode?: string; unit?: string; sellingPrice: number; trackInventory: boolean; isActive?: boolean };
type InventoryRow = { _id: string; quantity: number; productId: Product | string };
type CartLine = { product: Product; quantity: number };
type Sale = { _id: string; receiptNumber: string; items: Array<{ name: string; quantity: number; unitPrice: number; lineTotal: number }>; subtotal: number; discount: number; total: number; amountPaid: number; balanceDue: number; paymentStatus: string; createdAt: string; customer?: { name?: string; phone?: string } };
type PaymentMethod = "cash" | "bank_transfer" | "pos" | "other";
const money = (value: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(Number(value || 0));
const escapeHtml = (value: unknown) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function BusinessPosScreen() {
  const { businessId } = useLocalSearchParams<{ businessId: string }>();
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [balances, setBalances] = useState<InventoryRow[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [search, setSearch] = useState("");
  const [discount, setDiscount] = useState("0");
  const [amountPaid, setAmountPaid] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [lastSale, setLastSale] = useState<Sale | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const requestKey = useRef<{ fingerprint: string; key: string } | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (!businessId) return;
    if (refresh) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const base = `/businesses/${encodeURIComponent(businessId)}`;
      const [productRows, stockRows] = await Promise.all([
        apiRequest<Product[]>(`${base}/products`, { token }),
        apiRequest<InventoryRow[]>(`${base}/inventory`, { token }),
      ]);
      setProducts(productRows.filter((item) => item.isActive !== false));
      setBalances(stockRows);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load POS products.");
    } finally { setLoading(false); setRefreshing(false); }
  }, [businessId]);

  useEffect(() => { void load(); }, [load]);

  const stockMap = useMemo(() => {
    const map = new Map<string, number>();
    balances.forEach((row) => {
      const id = typeof row.productId === "string" ? row.productId : row.productId?._id;
      if (id) map.set(id, Number(row.quantity || 0));
    });
    return map;
  }, [balances]);
  const filtered = products.filter((product) => [product.name, product.sku || "", product.barcode || ""].some((value) => value.toLowerCase().includes(search.trim().toLowerCase())));
  const subtotal = cart.reduce((sum, line) => sum + Number(line.product.sellingPrice) * line.quantity, 0);
  const discountValue = discount.trim() === "" ? 0 : Number(discount);
  const safeDiscount = Number.isFinite(discountValue) ? Math.max(0, discountValue) : 0;
  const total = Math.max(0, subtotal - safeDiscount);
  const paid = amountPaid.trim() === "" ? total : Number(amountPaid);
  const balanceDue = Math.max(0, total - (Number.isFinite(paid) ? paid : 0));

  function addProduct(product: Product) {
    setError("");
    const current = cart.find((line) => line.product._id === product._id);
    const next = (current?.quantity || 0) + 1;
    if (product.trackInventory && next > (stockMap.get(product._id) || 0)) {
      setError(`Insufficient stock for ${product.name}. Available: ${stockMap.get(product._id) || 0}.`);
      return;
    }
    setCart((items) => current
      ? items.map((line) => line.product._id === product._id ? { ...line, quantity: next } : line)
      : [...items, { product, quantity: 1 }]);
  }

  function changeQuantity(productId: string, quantity: number) {
    if (quantity <= 0) { setCart((items) => items.filter((line) => line.product._id !== productId)); return; }
    const line = cart.find((item) => item.product._id === productId);
    if (!line) return;
    if (line.product.trackInventory && quantity > (stockMap.get(productId) || 0)) {
      setError(`Only ${stockMap.get(productId) || 0} ${line.product.unit || "units"} are available.`);
      return;
    }
    setError("");
    setCart((items) => items.map((item) => item.product._id === productId ? { ...item, quantity } : item));
  }

  async function checkout() {
    setError(""); setNotice("");
    if (!cart.length) { setError("Add at least one product to the cart."); return; }
    if (!Number.isFinite(discountValue) || discountValue < 0 || safeDiscount > subtotal) { setError("Enter a valid discount that does not exceed the subtotal."); return; }
    if (!Number.isFinite(paid) || paid < 0 || paid > total) { setError("Amount received must be between zero and the sale total."); return; }
    if (paid <= 0 && total > 0) { setError("Enter the amount received. A zero payment is allowed only for a fully discounted sale."); return; }

    const payload = {
      items: cart.map((line) => ({ productId: line.product._id, quantity: line.quantity })),
      discount: safeDiscount,
      payments: paid > 0 ? [{ method: paymentMethod, amount: paid }] : [],
      customer: { name: customerName.trim(), phone: customerPhone.trim() },
    };
    const fingerprint = JSON.stringify(payload);
    if (!requestKey.current || requestKey.current.fingerprint !== fingerprint) {
      requestKey.current = { fingerprint, key: `mobile-pos-${Date.now()}-${Math.random().toString(36).slice(2, 12)}` };
    }
    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const sale = await apiRequest<Sale>(`/businesses/${encodeURIComponent(String(businessId))}/sales`, {
        method: "POST", token, body: { ...payload, idempotencyKey: requestKey.current.key },
      });
      setLastSale(sale);
      setNotice("Sale completed. Inventory was updated by the server.");
      requestKey.current = null;
      setCart([]); setDiscount("0"); setAmountPaid(""); setCustomerName(""); setCustomerPhone("");
      await load(true);
    } catch (cause) {
      setError(cause instanceof Error ? `${cause.message} If the connection failed during checkout, retry without changing the cart to safely reuse the same request.` : "Unable to complete sale. Retry without changing the cart.");
    } finally { setSaving(false); }
  }

  async function shareReceipt(sale: Sale) {
    setSharing(true); setError("");
    try {
      const rows = sale.items.map((item) => `<tr><td>${escapeHtml(item.name)}</td><td>${item.quantity}</td><td>${money(item.unitPrice)}</td><td>${money(item.lineTotal)}</td></tr>`).join("");
      const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"/><style>body{font-family:Arial,sans-serif;color:#172B3A;padding:24px}h1{text-align:center;color:#075985}.muted{color:#64748b;text-align:center;font-size:12px}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{padding:9px 5px;border-bottom:1px solid #ddd;text-align:left;font-size:12px}th{background:#eaf3f8}.totals{margin:22px 0 0 auto;max-width:260px}.line{display:flex;justify-content:space-between;padding:5px 0;font-size:13px}.grand{font-weight:bold;font-size:17px;border-top:1px solid #94a3b8;padding-top:10px}</style></head><body><h1>SALES RECEIPT</h1><p class="muted">EduTrack Business · ${escapeHtml(sale.receiptNumber)}</p><p class="muted">${escapeHtml(new Date(sale.createdAt).toLocaleString())}</p><p>Customer: ${escapeHtml(sale.customer?.name || "Walk-in customer")}<br/>Phone: ${escapeHtml(sale.customer?.phone || "—")}</p><table><thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><div class="totals"><div class="line"><span>Subtotal</span><span>${money(sale.subtotal)}</span></div><div class="line"><span>Discount</span><span>-${money(sale.discount)}</span></div><div class="line grand"><span>Total</span><span>${money(sale.total)}</span></div><div class="line"><span>Paid</span><span>${money(sale.amountPaid)}</span></div><div class="line"><span>Balance due</span><span>${money(sale.balanceDue)}</span></div><div class="line"><span>Status</span><strong>${escapeHtml(sale.paymentStatus)}</strong></div></div><p class="muted">Thank you for your patronage.</p></body></html>`;
      const file = await Print.printToFileAsync({ html });
      if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this device.");
      await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: "Share sales receipt" });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to prepare receipt."); }
    finally { setSharing(false); }
  }

  return <ScrollView style={styles.screen} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}>
    <Pressable onPress={() => router.back()}><Text style={styles.back}>‹ Business workspace</Text></Pressable>
    <Text style={styles.eyebrow}>SALES COUNTER</Text><Text style={styles.title}>Point of Sale</Text><Text style={styles.subtitle}>Build a cart, collect payment and issue a receipt.</Text>
    <View style={styles.navRow}><Pressable onPress={() => router.push(`/(admin)/businesses/${businessId}/sales` as never)} style={styles.secondary}><Text style={styles.secondaryText}>Sales history</Text></Pressable><Pressable onPress={() => void load(true)} style={styles.secondary}><Text style={styles.secondaryText}>Refresh stock</Text></Pressable></View>
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {!!notice && <Text style={styles.notice}>{notice}</Text>}
    {lastSale && <View style={styles.receipt}><Text style={styles.section}>Sale completed</Text><Text style={styles.receiptNumber}>{lastSale.receiptNumber}</Text><Text style={styles.meta}>{new Date(lastSale.createdAt).toLocaleString()} · {lastSale.paymentStatus.toUpperCase()}</Text><Text style={styles.receiptTotal}>{money(lastSale.total)}</Text><Text style={styles.meta}>Paid {money(lastSale.amountPaid)} · Balance {money(lastSale.balanceDue)}</Text><Pressable disabled={sharing} onPress={() => void shareReceipt(lastSale)} style={styles.primary}>{sharing ? <ActivityIndicator color="#FFFFFF"/> : <Text style={styles.primaryText}>Share / print receipt (PDF)</Text>}</Pressable><Pressable onPress={() => setLastSale(null)}><Text style={styles.dismiss}>Dismiss receipt</Text></Pressable></View>}
    <View style={styles.panel}><Text style={styles.section}>Select products</Text><TextInput value={search} onChangeText={setSearch} style={styles.input} placeholder="Search product, SKU or barcode" placeholderTextColor="#94A3B8"/>
      {loading && !products.length ? <ActivityIndicator color="#0B6E99" style={styles.loader}/> : filtered.length ? filtered.map((product) => {
        const stock = stockMap.get(product._id) || 0;
        const unavailable = product.trackInventory && stock <= 0;
        return <Pressable key={product._id} disabled={unavailable} onPress={() => addProduct(product)} style={[styles.product, unavailable && styles.disabled]}><View style={styles.flex}><Text style={styles.productName}>{product.name}</Text><Text style={styles.meta}>{product.sku || "No SKU"} · {product.trackInventory ? `${stock} ${product.unit || "units"} available` : "Stock not tracked"}</Text></View><View><Text style={styles.price}>{money(product.sellingPrice)}</Text><Text style={styles.add}>{unavailable ? "Out of stock" : "+ Add"}</Text></View></Pressable>;
      }) : <Text style={styles.empty}>No matching products found.</Text>}
    </View>
    <View style={styles.panel}><Text style={styles.section}>Current sale · {cart.length} products</Text>
      {!cart.length ? <Text style={styles.empty}>Your cart is empty. Select products above.</Text> : cart.map((line) => <View key={line.product._id} style={styles.cartLine}><View style={styles.flex}><Text style={styles.productName}>{line.product.name}</Text><Text style={styles.meta}>{money(line.product.sellingPrice)} each</Text></View><View style={styles.quantity}><Pressable onPress={() => changeQuantity(line.product._id,line.quantity-1)} style={styles.qtyButton}><Text style={styles.qtyText}>−</Text></Pressable><Text style={styles.qtyValue}>{line.quantity}</Text><Pressable onPress={() => changeQuantity(line.product._id,line.quantity+1)} style={styles.qtyButton}><Text style={styles.qtyText}>+</Text></Pressable></View><Text style={styles.lineTotal}>{money(line.product.sellingPrice*line.quantity)}</Text></View>)}
      <Text style={styles.label}>Customer name (optional)</Text><TextInput value={customerName} onChangeText={setCustomerName} style={styles.input} placeholder="Walk-in customer" placeholderTextColor="#94A3B8"/>
      <Text style={styles.label}>Customer phone (optional)</Text><TextInput value={customerPhone} onChangeText={setCustomerPhone} style={styles.input} keyboardType="phone-pad" placeholder="Phone number" placeholderTextColor="#94A3B8"/>
      <Text style={styles.label}>Discount</Text><TextInput value={discount} onChangeText={setDiscount} style={styles.input} keyboardType="decimal-pad" placeholder="0" placeholderTextColor="#94A3B8"/>
      <View style={styles.summaryLine}><Text style={styles.meta}>Subtotal</Text><Text style={styles.summaryValue}>{money(subtotal)}</Text></View><View style={styles.summaryLine}><Text style={styles.meta}>Discount</Text><Text style={styles.summaryValue}>−{money(safeDiscount)}</Text></View><View style={[styles.summaryLine,styles.totalLine]}><Text style={styles.totalLabel}>Total</Text><Text style={styles.totalValue}>{money(total)}</Text></View>
      <Text style={styles.label}>Payment method</Text><View style={styles.chips}>{([{value:"cash",label:"Cash"},{value:"bank_transfer",label:"Transfer"},{value:"pos",label:"POS / Card"},{value:"other",label:"Other"}] as const).map((item)=><Pressable key={item.value} onPress={()=>setPaymentMethod(item.value)} style={[styles.chip,paymentMethod===item.value&&styles.chipActive]}><Text style={[styles.chipText,paymentMethod===item.value&&styles.chipTextActive]}>{item.label}</Text></Pressable>)}</View>
      <Text style={styles.label}>Amount received (blank = full payment)</Text><TextInput value={amountPaid} onChangeText={setAmountPaid} style={styles.input} keyboardType="decimal-pad" placeholder={money(total)} placeholderTextColor="#94A3B8"/>
      <View style={styles.summaryLine}><Text style={styles.meta}>Balance due</Text><Text style={styles.balance}>{money(balanceDue)}</Text></View>
      <Pressable disabled={saving||loading||!cart.length} onPress={()=>void checkout()} style={[styles.primary,(saving||loading||!cart.length)&&styles.disabled]}>{saving?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.primaryText}>Complete sale</Text>}</Pressable>
      <Text style={styles.footnote}>Checkout requires a live connection. The server rechecks product prices and stock and records inventory movements atomically. Failed network retries reuse the same request key.</Text>
    </View>
  </ScrollView>;
}

const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:"#F3F7FB"},content:{padding:18,paddingTop:52,paddingBottom:48},back:{color:"#0B6E99",fontSize:12,fontWeight:"900",marginBottom:18},
 eyebrow:{color:"#0B6E99",fontSize:10,fontWeight:"900",letterSpacing:1},title:{color:"#142B3A",fontSize:26,fontWeight:"900",marginTop:6},subtitle:{color:"#64748B",fontSize:12,lineHeight:18,marginTop:5},
 navRow:{flexDirection:"row",gap:8,marginTop:15,marginBottom:4},secondary:{backgroundColor:"#E0F2FE",borderRadius:9,paddingHorizontal:13,paddingVertical:10},secondaryText:{color:"#075985",fontSize:11,fontWeight:"900"},
 panel:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E2EAF0",borderRadius:14,padding:14,marginTop:14},section:{color:"#142B3A",fontSize:16,fontWeight:"900",marginBottom:11},
 input:{borderWidth:1,borderColor:"#CBD5E1",borderRadius:9,padding:12,color:"#1E293B",fontSize:12,backgroundColor:"#FFFFFF"},product:{flexDirection:"row",alignItems:"center",gap:12,borderBottomWidth:1,borderBottomColor:"#EDF2F6",paddingVertical:12},flex:{flex:1,minWidth:0},productName:{color:"#1E293B",fontSize:13,fontWeight:"900"},meta:{color:"#64748B",fontSize:10,marginTop:5},price:{color:"#075985",fontSize:13,fontWeight:"900",textAlign:"right"},add:{color:"#0B6E99",fontSize:10,fontWeight:"900",textAlign:"right",marginTop:4},
 cartLine:{flexDirection:"row",alignItems:"center",gap:8,paddingVertical:12,borderBottomWidth:1,borderBottomColor:"#EDF2F6"},quantity:{flexDirection:"row",alignItems:"center",gap:8},qtyButton:{width:28,height:28,borderRadius:8,backgroundColor:"#EAF3F8",alignItems:"center",justifyContent:"center"},qtyText:{color:"#075985",fontSize:18,fontWeight:"900"},qtyValue:{color:"#1E293B",fontSize:12,fontWeight:"900",minWidth:16,textAlign:"center"},lineTotal:{color:"#075985",fontSize:11,fontWeight:"900",minWidth:70,textAlign:"right"},
 label:{color:"#475569",fontSize:11,fontWeight:"800",marginTop:13,marginBottom:6},summaryLine:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",paddingTop:10},summaryValue:{color:"#334155",fontSize:12,fontWeight:"800"},totalLine:{borderTopWidth:1,borderTopColor:"#E2EAF0",marginTop:10},totalLabel:{color:"#142B3A",fontSize:15,fontWeight:"900"},totalValue:{color:"#075985",fontSize:20,fontWeight:"900"},balance:{color:"#B45309",fontSize:13,fontWeight:"900"},
 chips:{flexDirection:"row",flexWrap:"wrap",gap:7},chip:{borderWidth:1,borderColor:"#D7E2EA",borderRadius:9,paddingHorizontal:10,paddingVertical:9},chipActive:{backgroundColor:"#075985",borderColor:"#075985"},chipText:{color:"#334155",fontSize:10,fontWeight:"800"},chipTextActive:{color:"#FFFFFF"},
 primary:{backgroundColor:"#0B6E99",borderRadius:10,padding:14,alignItems:"center",marginTop:15},primaryText:{color:"#FFFFFF",fontSize:12,fontWeight:"900"},disabled:{opacity:0.45},empty:{color:"#64748B",fontSize:12,paddingVertical:15},loader:{margin:20},
 error:{color:"#B91C1C",backgroundColor:"#FEE2E2",borderRadius:9,padding:11,fontSize:11,marginTop:12},notice:{color:"#166534",backgroundColor:"#DCFCE7",borderRadius:9,padding:11,fontSize:11,marginTop:12},
 receipt:{backgroundColor:"#F0FDF4",borderWidth:1,borderColor:"#BBF7D0",borderRadius:13,padding:14,marginTop:14},receiptNumber:{color:"#166534",fontSize:16,fontWeight:"900"},receiptTotal:{color:"#14532D",fontSize:24,fontWeight:"900",marginTop:10},dismiss:{color:"#166534",fontSize:11,fontWeight:"800",textAlign:"center",paddingTop:12},footnote:{color:"#94A3B8",fontSize:10,lineHeight:15,marginTop:12}
});
