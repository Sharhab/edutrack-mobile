import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type Supplier = { _id: string; name: string; contactPerson?: string; phone?: string; email?: string; address?: string; notes?: string };
type Product = { _id: string; name: string; sku?: string; unit: string; costPrice: number; trackInventory: boolean };
type PurchaseItem = { productId: string; productName: string; quantity: number; unitCost: number; lineTotal: number };
type Purchase = { _id: string; purchaseNumber: string; supplierId?: Supplier | string | null; items: PurchaseItem[]; subtotal: number; additionalCost: number; total: number; amountPaid: number; balanceDue: number; paymentStatus: string; status: "draft" | "received" | "cancelled"; createdAt: string };

type Tab = "purchases" | "suppliers";
const money = (value: number) => `₦${Number(value || 0).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;

export function BusinessPurchasesScreen() {
  const { businessId } = useLocalSearchParams<{ businessId: string }>();
  const router = useRouter();
  const base = useMemo(() => `/businesses/${encodeURIComponent(String(businessId || ""))}`, [businessId]);
  const [tab, setTab] = useState<Tab>("purchases");
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showSupplierForm, setShowSupplierForm] = useState(false);
  const [showPurchaseForm, setShowPurchaseForm] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitCost, setUnitCost] = useState("");
  const [additionalCost, setAdditionalCost] = useState("0");
  const [amountPaid, setAmountPaid] = useState("0");
  const [note, setNote] = useState("");

  const load = useCallback(async (refresh = false) => {
    if (!businessId) return;
    if (refresh) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [supplierRows, productRows, purchaseRows] = await Promise.all([
        apiRequest<Supplier[]>(`${base}/suppliers`, { token }),
        apiRequest<Product[]>(`${base}/products`, { token }),
        apiRequest<Purchase[]>(`${base}/purchases`, { token }),
      ]);
      setSuppliers(supplierRows);
      setProducts(productRows);
      setPurchases(purchaseRows);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load suppliers and purchases.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [base, businessId]);

  useEffect(() => { void load(); }, [load]);

  const selectedProduct = products.find((item) => item._id === productId);
  const purchaseTotal = (Number(quantity) || 0) * (Number(unitCost) || 0) + (Number(additionalCost) || 0);

  async function createSupplier() {
    if (supplierName.trim().length < 2) { setError("Supplier name must contain at least 2 characters."); return; }
    setSaving(true); setError(""); setNotice("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest<Supplier>(`${base}/suppliers`, {
        method: "POST", token,
        body: { name: supplierName.trim(), contactPerson: contactPerson.trim(), phone: phone.trim(), email: email.trim(), address: address.trim() },
      });
      setSupplierName(""); setContactPerson(""); setPhone(""); setEmail(""); setAddress("");
      setShowSupplierForm(false); setNotice("Supplier created successfully.");
      await load(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to create supplier.");
    } finally { setSaving(false); }
  }

  async function createPurchase() {
    const qty = Number(quantity); const cost = Number(unitCost);
    const extra = Number(additionalCost || 0); const paid = Number(amountPaid || 0);
    if (!productId) { setError("Select a product for this purchase."); return; }
    if (!quantity.trim() || !Number.isFinite(qty) || qty <= 0 || !unitCost.trim() || !Number.isFinite(cost) || cost < 0) {
      setError("Enter a valid positive quantity and a non-negative unit cost."); return;
    }
    if (!Number.isFinite(extra) || extra < 0 || !Number.isFinite(paid) || paid < 0) {
      setError("Additional cost and amount paid must be valid non-negative amounts."); return;
    }
    if (paid > purchaseTotal) { setError("Amount paid cannot exceed the purchase total."); return; }
    setSaving(true); setError(""); setNotice("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest<Purchase>(`${base}/purchases`, {
        method: "POST", token,
        body: {
          supplierId: supplierId || null,
          items: [{ productId, quantity: qty, unitCost: cost }],
          additionalCost: extra,
          amountPaid: paid,
          note: note.trim(),
        },
      });
      setProductId(""); setQuantity("1"); setUnitCost(""); setAdditionalCost("0"); setAmountPaid("0"); setNote(""); setSupplierId("");
      setShowPurchaseForm(false); setNotice("Purchase saved as a draft. Receive it when the goods physically arrive to update stock.");
      await load(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to record purchase.");
    } finally { setSaving(false); }
  }

  async function receivePurchase(purchase: Purchase) {
    setSaving(true); setError(""); setNotice("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest<Purchase>(`${base}/purchases/${encodeURIComponent(purchase._id)}/receive`, { method: "POST", token });
      setNotice(`Purchase ${purchase.purchaseNumber} received. Inventory has been updated.`);
      await load(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to receive this purchase.");
    } finally { setSaving(false); }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}>
      <Pressable onPress={() => router.back()}><Text style={styles.back}>‹ Business workspace</Text></Pressable>
      <Text style={styles.brand}>BUSINESS PROCUREMENT</Text>
      <Text style={styles.title}>Suppliers & purchases</Text>
      <Text style={styles.subtitle}>Maintain supplier contacts, record purchase costs and receive goods into inventory.</Text>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!notice && <Text style={styles.notice}>{notice}</Text>}
      <View style={styles.tabs}>
        {(["purchases", "suppliers"] as const).map((item) => (
          <Pressable key={item} onPress={() => setTab(item)} style={[styles.tab, tab === item && styles.tabActive]}>
            <Text style={[styles.tabText, tab === item && styles.tabTextActive]}>{item === "purchases" ? "Purchases" : "Suppliers"}</Text>
          </Pressable>
        ))}
      </View>

      {tab === "suppliers" ? <>
        <Pressable onPress={() => setShowSupplierForm((value) => !value)} style={styles.primary}>
          <Text style={styles.primaryText}>{showSupplierForm ? "Close supplier form" : "+ Add supplier"}</Text>
        </Pressable>
        {showSupplierForm && <View style={styles.card}>
          <Text style={styles.section}>New supplier</Text>
          <Field label="Supplier name *" value={supplierName} onChangeText={setSupplierName} placeholder="Company or individual" />
          <Field label="Contact person" value={contactPerson} onChangeText={setContactPerson} placeholder="Contact name" />
          <Field label="Phone" value={phone} onChangeText={setPhone} placeholder="Phone number" keyboardType="phone-pad" />
          <Field label="Email" value={email} onChangeText={setEmail} placeholder="Email address" keyboardType="email-address" />
          <Field label="Address" value={address} onChangeText={setAddress} placeholder="Supplier address" />
          <Pressable disabled={saving} onPress={() => void createSupplier()} style={[styles.primary, saving && styles.disabled]}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Save supplier</Text>}
          </Pressable>
        </View>}
        <Text style={styles.section}>Suppliers ({suppliers.length})</Text>
        {loading && !suppliers.length ? <ActivityIndicator color="#0B6E99" style={styles.loader} /> : suppliers.length ? suppliers.map((supplier) => (
          <View key={supplier._id} style={styles.card}>
            <Text style={styles.itemTitle}>{supplier.name}</Text>
            {!!supplier.contactPerson && <Text style={styles.meta}>Contact: {supplier.contactPerson}</Text>}
            {!!supplier.phone && <Text style={styles.meta}>Phone: {supplier.phone}</Text>}
            {!!supplier.email && <Text style={styles.meta}>{supplier.email}</Text>}
            {!!supplier.address && <Text style={styles.meta}>{supplier.address}</Text>}
          </View>
        )) : <Text style={styles.empty}>No suppliers added yet.</Text>}
      </> : <>
        <Pressable onPress={() => setShowPurchaseForm((value) => !value)} style={styles.primary}>
          <Text style={styles.primaryText}>{showPurchaseForm ? "Close purchase form" : "+ Record purchase"}</Text>
        </Pressable>
        {showPurchaseForm && <View style={styles.card}>
          <Text style={styles.section}>New purchase</Text>
          <Text style={styles.label}>Supplier (optional)</Text>
          <View style={styles.chips}>
            <Pressable onPress={() => setSupplierId("")} style={[styles.chip, !supplierId && styles.chipActive]}><Text style={styles.chipText}>No supplier</Text></Pressable>
            {suppliers.map((supplier) => <Pressable key={supplier._id} onPress={() => setSupplierId(supplier._id)} style={[styles.chip, supplierId === supplier._id && styles.chipActive]}><Text style={styles.chipText}>{supplier.name}</Text></Pressable>)}
          </View>
          <Text style={styles.label}>Product *</Text>
          <View style={styles.chips}>
            {products.map((product) => <Pressable key={product._id} onPress={() => { setProductId(product._id); setUnitCost(String(product.costPrice ?? 0)); }} style={[styles.chip, productId === product._id && styles.chipActive]}><Text style={styles.chipText}>{product.name}</Text></Pressable>)}
          </View>
          <Field label={`Quantity (${selectedProduct?.unit || "units"}) *`} value={quantity} onChangeText={setQuantity} placeholder="1" keyboardType="decimal-pad" />
          <Field label="Unit cost (₦) *" value={unitCost} onChangeText={setUnitCost} placeholder="0.00" keyboardType="decimal-pad" />
          <Field label="Additional cost (₦)" value={additionalCost} onChangeText={setAdditionalCost} placeholder="0.00" keyboardType="decimal-pad" />
          <Field label="Amount paid (₦)" value={amountPaid} onChangeText={setAmountPaid} placeholder="0.00" keyboardType="decimal-pad" />
          <Field label="Note" value={note} onChangeText={setNote} placeholder="Invoice number or purchase note" />
          <View style={styles.totalRow}><Text style={styles.totalLabel}>Estimated total</Text><Text style={styles.totalValue}>{money(purchaseTotal)}</Text></View>
          <Text style={styles.hint}>Saving creates a draft only. Stock increases after you confirm receipt of the goods.</Text>
          <Pressable disabled={saving || products.length === 0} onPress={() => void createPurchase()} style={[styles.primary, (saving || products.length === 0) && styles.disabled]}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Save purchase draft</Text>}
          </Pressable>
        </View>}
        <Text style={styles.section}>Purchase records ({purchases.length})</Text>
        {loading && !purchases.length ? <ActivityIndicator color="#0B6E99" style={styles.loader} /> : purchases.length ? purchases.map((purchase) => {
          const supplier = purchase.supplierId && typeof purchase.supplierId === "object" ? purchase.supplierId.name : "No supplier";
          return <View key={purchase._id} style={styles.card}>
            <View style={styles.row}><Text style={styles.itemTitle}>{purchase.purchaseNumber}</Text><Text style={[styles.status, purchase.status === "received" ? styles.received : styles.draft]}>{purchase.status.toUpperCase()}</Text></View>
            <Text style={styles.meta}>{supplier} · {purchase.items?.length || 0} item(s)</Text>
            {purchase.items?.map((item, index) => <Text key={`${purchase._id}-${index}`} style={styles.meta}>{item.productName} · {item.quantity} × {money(item.unitCost)}</Text>)}
            <View style={styles.totalRow}><Text style={styles.totalLabel}>Total</Text><Text style={styles.totalValue}>{money(purchase.total)}</Text></View>
            <Text style={styles.meta}>Paid: {money(purchase.amountPaid)} · Balance: {money(purchase.balanceDue)} · {purchase.paymentStatus}</Text>
            {purchase.status === "draft" && <Pressable disabled={saving} onPress={() => void receivePurchase(purchase)} style={[styles.secondary, saving && styles.disabled]}><Text style={styles.secondaryText}>Confirm goods received</Text></Pressable>}
          </View>;
        }) : <Text style={styles.empty}>No purchases recorded yet.</Text>}
      </>}
    </ScrollView>
  );
}

function Field({ label, value, onChangeText, placeholder, keyboardType }: {
  label: string; value: string; onChangeText: (value: string) => void; placeholder: string;
  keyboardType?: "default" | "decimal-pad" | "phone-pad" | "email-address";
}) {
  return <><Text style={styles.label}>{label}</Text><TextInput value={value} onChangeText={onChangeText} style={styles.input} placeholder={placeholder} keyboardType={keyboardType || "default"} autoCapitalize={keyboardType === "email-address" ? "none" : "sentences"} /></>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" }, content: { padding: 18, paddingTop: 52, paddingBottom: 44 },
  back: { color: "#0B6E99", fontSize: 12, fontWeight: "900", marginBottom: 18 }, brand: { color: "#0B6E99", fontSize: 10, fontWeight: "900", letterSpacing: 1 },
  title: { color: "#142B3A", fontSize: 25, fontWeight: "900", marginTop: 7 }, subtitle: { color: "#64748B", fontSize: 12, lineHeight: 18, marginTop: 6 },
  tabs: { flexDirection: "row", gap: 8, marginTop: 20 }, tab: { flex: 1, padding: 12, borderRadius: 10, backgroundColor: "#E2EAF0", alignItems: "center" },
  tabActive: { backgroundColor: "#075985" }, tabText: { color: "#475569", fontSize: 12, fontWeight: "800" }, tabTextActive: { color: "#FFFFFF" },
  primary: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 13, alignItems: "center", marginTop: 13 }, primaryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  secondary: { backgroundColor: "#E0F2FE", borderRadius: 9, padding: 12, alignItems: "center", marginTop: 12 }, secondaryText: { color: "#075985", fontSize: 11, fontWeight: "900" },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 11 },
  section: { color: "#142B3A", fontSize: 15, fontWeight: "900", marginTop: 18, marginBottom: 8 }, label: { color: "#475569", fontSize: 11, fontWeight: "800", marginTop: 12, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B", fontSize: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 }, chip: { borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8 },
  chipActive: { backgroundColor: "#DFF2FA", borderColor: "#0B6E99" }, chipText: { color: "#334155", fontSize: 10, fontWeight: "700" },
  itemTitle: { color: "#1E293B", fontSize: 14, fontWeight: "900" }, meta: { color: "#64748B", fontSize: 10, marginTop: 6 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, status: { fontSize: 9, fontWeight: "900", paddingHorizontal: 8, paddingVertical: 5, borderRadius: 7, overflow: "hidden" },
  received: { color: "#166534", backgroundColor: "#DCFCE7" }, draft: { color: "#92400E", backgroundColor: "#FEF3C7" },
  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 13 }, totalLabel: { color: "#475569", fontSize: 11, fontWeight: "800" }, totalValue: { color: "#0B6E99", fontSize: 17, fontWeight: "900" },
  hint: { color: "#64748B", fontSize: 10, lineHeight: 16, marginTop: 10 }, empty: { color: "#64748B", backgroundColor: "#FFFFFF", padding: 16, borderRadius: 11, fontSize: 12, marginTop: 10 },
  loader: { marginTop: 25 }, error: { color: "#B91C1C", backgroundColor: "#FEE2E2", padding: 10, borderRadius: 9, fontSize: 12, marginTop: 12 },
  notice: { color: "#166534", backgroundColor: "#DCFCE7", padding: 10, borderRadius: 9, fontSize: 12, marginTop: 12 }, disabled: { opacity: 0.55 },
});
