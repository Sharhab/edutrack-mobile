import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type Category = { _id: string; name: string; description?: string };
type Product = {
  _id: string; name: string; sku?: string; barcode?: string; unit: string;
  costPrice: number; sellingPrice: number; trackInventory: boolean;
  categoryId?: Category | string | null; description?: string;
};
type InventoryRow = { _id: string; quantity: number; productId: Product };
type Tab = "products" | "inventory";

const money = (value: number) => `₦${Number(value || 0).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;

export function BusinessCatalogScreen() {
  const { businessId } = useLocalSearchParams<{ businessId: string }>();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("products");
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showProductForm, setShowProductForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [unit, setUnit] = useState("piece");
  const [costPrice, setCostPrice] = useState("");
  const [sellingPrice, setSellingPrice] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [adjustmentType, setAdjustmentType] = useState<"opening" | "adjustment_in" | "adjustment_out">("opening");
  const [adjustmentQuantity, setAdjustmentQuantity] = useState("");
  const [adjustmentNote, setAdjustmentNote] = useState("");

  const base = useMemo(() => `/businesses/${encodeURIComponent(String(businessId || ""))}`, [businessId]);

  const load = useCallback(async (refresh = false) => {
    if (!businessId) return;
    if (refresh) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const [productRows, categoryRows, stockRows] = await Promise.all([
        apiRequest<Product[]>(`${base}/products`, { token }),
        apiRequest<Category[]>(`${base}/categories`, { token }),
        apiRequest<InventoryRow[]>(`${base}/inventory`, { token }),
      ]);
      setProducts(productRows);
      setCategories(categoryRows);
      setInventory(stockRows);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load products and inventory.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [base, businessId]);

  useEffect(() => { void load(); }, [load]);

  async function createCategory() {
    const value = newCategoryName.trim();
    if (value.length < 2) { setError("Category name must contain at least 2 characters."); return; }
    setSaving(true); setError(""); setNotice("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      const created = await apiRequest<Category>(`${base}/categories`, {
        method: "POST", token, body: { name: value },
      });
      setCategories((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name)));
      setCategoryId(created._id);
      setNewCategoryName("");
      setNotice("Category created.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to create category.");
    } finally { setSaving(false); }
  }

  async function createProduct() {
    setError(""); setNotice("");
    const cost = Number(costPrice); const selling = Number(sellingPrice);
    if (name.trim().length < 2) { setError("Product name must contain at least 2 characters."); return; }
    if (!costPrice.trim() || !sellingPrice.trim() || !Number.isFinite(cost) || !Number.isFinite(selling) || cost < 0 || selling < 0) {
      setError("Enter valid non-negative cost and selling prices."); return;
    }
    setSaving(true);
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest<Product>(`${base}/products`, {
        method: "POST", token,
        body: { name: name.trim(), sku: sku.trim(), unit: unit.trim() || "piece", costPrice: cost, sellingPrice: selling, categoryId: categoryId || null, trackInventory: true },
      });
      setName(""); setSku(""); setUnit("piece"); setCostPrice(""); setSellingPrice(""); setCategoryId("");
      setShowProductForm(false); setNotice("Product created successfully.");
      await load(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to create product.");
    } finally { setSaving(false); }
  }

  const selectedStock = inventory.find((row) => row.productId?._id === selectedProductId)?.quantity ?? 0;

  async function adjustStock() {
    const quantity = Number(adjustmentQuantity);
    if (!selectedProductId) { setError("Select a product before adjusting stock."); return; }
    if (!adjustmentQuantity.trim() || !Number.isFinite(quantity) || quantity <= 0) { setError("Enter a valid quantity greater than zero."); return; }
    if (adjustmentType === "adjustment_out" && quantity > selectedStock) {
      setError(`Cannot issue ${quantity} ${selectedProduct?.unit || "units"}. Only ${selectedStock} ${selectedProduct?.unit || "units"} are available.`);
      return;
    }
    setSaving(true); setError(""); setNotice("");
    try {
      const token = await sessionStorage.getToken();
      if (!token) throw new Error("Please sign in again.");
      await apiRequest(`${base}/inventory/adjustments`, {
        method: "POST", token,
        body: { productId: selectedProductId, type: adjustmentType, quantity, note: adjustmentNote.trim() },
      });
      setAdjustmentQuantity(""); setAdjustmentNote("");
      setNotice("Stock adjustment saved.");
      await load(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to adjust stock.");
    } finally { setSaving(false); }
  }

  const selectedProduct = products.find((product) => product._id === selectedProductId);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}>
      <Pressable onPress={() => router.back()}><Text style={styles.back}>‹ Business workspace</Text></Pressable>
      <Text style={styles.brand}>BUSINESS CATALOG</Text>
      <Text style={styles.title}>Products & inventory</Text>
      <Text style={styles.subtitle}>Manage product details, prices, categories and stock balances for this business.</Text>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!notice && <Text style={styles.notice}>{notice}</Text>}
      <View style={styles.tabs}>
        {(["products", "inventory"] as const).map((item) => (
          <Pressable key={item} onPress={() => setTab(item)} style={[styles.tab, tab === item && styles.tabActive]}>
            <Text style={[styles.tabText, tab === item && styles.tabTextActive]}>{item === "products" ? "Products" : "Inventory"}</Text>
          </Pressable>
        ))}
      </View>

      {tab === "products" ? <>
        <Pressable onPress={() => setShowProductForm((value) => !value)} style={styles.primary}>
          <Text style={styles.primaryText}>{showProductForm ? "Close product form" : "+ Add product"}</Text>
        </Pressable>
        {showProductForm && <View style={styles.card}>
          <Text style={styles.section}>New product</Text>
          <Text style={styles.label}>Product name</Text>
          <TextInput value={name} onChangeText={setName} style={styles.input} placeholder="e.g. Exercise book" maxLength={160} />
          <Text style={styles.label}>SKU (optional)</Text>
          <TextInput value={sku} onChangeText={setSku} style={styles.input} placeholder="Product code" autoCapitalize="characters" />
          <Text style={styles.label}>Unit</Text>
          <TextInput value={unit} onChangeText={setUnit} style={styles.input} placeholder="piece, pack, bottle..." />
          <Text style={styles.label}>Cost price (₦)</Text>
          <TextInput value={costPrice} onChangeText={setCostPrice} style={styles.input} keyboardType="decimal-pad" placeholder="0.00" />
          <Text style={styles.label}>Selling price (₦)</Text>
          <TextInput value={sellingPrice} onChangeText={setSellingPrice} style={styles.input} keyboardType="decimal-pad" placeholder="0.00" />
          <Text style={styles.label}>Category</Text>
          <View style={styles.chips}>
            <Pressable onPress={() => setCategoryId("")} style={[styles.chip, !categoryId && styles.chipActive]}><Text style={styles.chipText}>Uncategorised</Text></Pressable>
            {categories.map((category) => <Pressable key={category._id} onPress={() => setCategoryId(category._id)} style={[styles.chip, categoryId === category._id && styles.chipActive]}><Text style={styles.chipText}>{category.name}</Text></Pressable>)}
          </View>
          <Text style={styles.label}>Create category</Text>
          <View style={styles.inline}>
            <TextInput value={newCategoryName} onChangeText={setNewCategoryName} style={[styles.input, styles.flex]} placeholder="Category name" />
            <Pressable disabled={saving} onPress={() => void createCategory()} style={styles.secondary}><Text style={styles.secondaryText}>Add</Text></Pressable>
          </View>
          <Pressable disabled={saving} onPress={() => void createProduct()} style={[styles.primary, saving && styles.disabled]}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Save product</Text>}
          </Pressable>
        </View>}
        <Text style={styles.section}>Products ({products.length})</Text>
        {loading && !products.length ? <ActivityIndicator color="#0B6E99" style={styles.loader} /> : products.length ? products.map((product) => (
          <View key={product._id} style={styles.card}>
            <Text style={styles.productName}>{product.name}</Text>
            <Text style={styles.meta}>{product.sku ? `SKU: ${product.sku} · ` : ""}${product.unit}</Text>
            <View style={styles.priceRow}><Text style={styles.price}>Cost {money(product.costPrice)}</Text><Text style={styles.price}>Sell {money(product.sellingPrice)}</Text></View>
            <Text style={styles.meta}>{product.categoryId && typeof product.categoryId === "object" ? product.categoryId.name : "No category"} · {product.trackInventory ? "Stock tracked" : "Stock not tracked"}</Text>
          </View>
        )) : <Text style={styles.empty}>No products yet. Add the first product to this business.</Text>}
      </> : <>
        <Text style={styles.section}>Stock balances ({inventory.length})</Text>
        {loading && !inventory.length ? <ActivityIndicator color="#0B6E99" style={styles.loader} /> : inventory.length ? inventory.map((row) => (
          <View key={row._id} style={styles.card}>
            <Text style={styles.productName}>{row.productId?.name || "Product"}</Text>
            <Text style={styles.meta}>{row.productId?.sku || row.productId?.unit || "Stock item"}</Text>
            <Text style={styles.stock}>{Number(row.quantity || 0).toLocaleString("en-NG")} {row.productId?.unit || "units"}</Text>
          </View>
        )) : <Text style={styles.empty}>No stock balances yet. Record an opening quantity below.</Text>}
        <View style={styles.card}>
          <Text style={styles.section}>Stock adjustment</Text>
          <Text style={styles.label}>Product</Text>
          <View style={styles.chips}>{products.filter((product) => product.trackInventory).map((product) => (
            <Pressable key={product._id} onPress={() => setSelectedProductId(product._id)} style={[styles.chip, selectedProductId === product._id && styles.chipActive]}><Text style={styles.chipText}>{product.name}</Text></Pressable>
          ))}</View>
          {!products.some((product) => product.trackInventory) && <Text style={styles.meta}>Create a product with stock tracking enabled first.</Text>}
          {!!selectedProduct && <Text style={styles.meta}>Selected: {selectedProduct.name} · Available: {selectedStock.toLocaleString("en-NG")} {selectedProduct.unit || "units"}</Text>}
          <Text style={styles.label}>Adjustment type</Text>
          <View style={styles.chips}>
            {([{ value: "opening", label: "Opening stock" }, { value: "adjustment_in", label: "Stock in" }, { value: "adjustment_out", label: "Stock out" }] as const).map((item) => (
              <Pressable key={item.value} onPress={() => setAdjustmentType(item.value)} style={[styles.chip, adjustmentType === item.value && styles.chipActive]}><Text style={styles.chipText}>{item.label}</Text></Pressable>
            ))}
          </View>
          <Text style={styles.label}>Quantity</Text>
          <TextInput value={adjustmentQuantity} onChangeText={setAdjustmentQuantity} style={styles.input} keyboardType="decimal-pad" placeholder="Enter quantity" />
          <Text style={styles.label}>Note (optional)</Text>
          <TextInput value={adjustmentNote} onChangeText={setAdjustmentNote} style={styles.input} placeholder="Reason for adjustment" maxLength={500} />
          <Pressable disabled={saving || !products.some((product) => product.trackInventory)} onPress={() => void adjustStock()} style={[styles.primary, saving && styles.disabled]}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Save stock adjustment</Text>}
          </Pressable>
        </View>
      </>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F7FB" },
  content: { padding: 18, paddingTop: 52, paddingBottom: 44 },
  back: { color: "#0B6E99", fontSize: 12, fontWeight: "900", marginBottom: 18 },
  brand: { color: "#0B6E99", fontSize: 10, fontWeight: "900", letterSpacing: 1 },
  title: { color: "#142B3A", fontSize: 25, fontWeight: "900", marginTop: 7 },
  subtitle: { color: "#64748B", fontSize: 12, lineHeight: 18, marginTop: 6 },
  tabs: { flexDirection: "row", gap: 8, marginTop: 20 },
  tab: { flex: 1, padding: 12, borderRadius: 10, backgroundColor: "#E2EAF0", alignItems: "center" },
  tabActive: { backgroundColor: "#075985" },
  tabText: { color: "#475569", fontSize: 12, fontWeight: "800" },
  tabTextActive: { color: "#FFFFFF" },
  primary: { backgroundColor: "#0B6E99", borderRadius: 10, padding: 13, alignItems: "center", marginTop: 13 },
  primaryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  secondary: { backgroundColor: "#E0F2FE", borderRadius: 9, paddingHorizontal: 15, justifyContent: "center" },
  secondaryText: { color: "#075985", fontSize: 11, fontWeight: "900" },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2EAF0", borderRadius: 12, padding: 14, marginTop: 11 },
  section: { color: "#142B3A", fontSize: 15, fontWeight: "900", marginTop: 18, marginBottom: 8 },
  label: { color: "#475569", fontSize: 11, fontWeight: "800", marginTop: 12, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 11, color: "#1E293B", fontSize: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: { borderWidth: 1, borderColor: "#D7E2EA", borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8 },
  chipActive: { backgroundColor: "#DFF2FA", borderColor: "#0B6E99" },
  chipText: { color: "#334155", fontSize: 10, fontWeight: "700" },
  inline: { flexDirection: "row", gap: 8, alignItems: "stretch" },
  flex: { flex: 1 },
  productName: { color: "#1E293B", fontSize: 14, fontWeight: "900" },
  meta: { color: "#64748B", fontSize: 10, marginTop: 6 },
  priceRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 12, gap: 8 },
  price: { color: "#0B6E99", fontSize: 11, fontWeight: "800" },
  stock: { color: "#0B6E99", fontSize: 21, fontWeight: "900", marginTop: 9 },
  empty: { color: "#64748B", backgroundColor: "#FFFFFF", padding: 16, borderRadius: 11, fontSize: 12, marginTop: 10 },
  loader: { marginTop: 25 },
  error: { color: "#B91C1C", backgroundColor: "#FEE2E2", padding: 10, borderRadius: 9, fontSize: 12, marginTop: 12 },
  notice: { color: "#166534", backgroundColor: "#DCFCE7", padding: 10, borderRadius: 9, fontSize: 12, marginTop: 12 },
  disabled: { opacity: 0.55 },
});
