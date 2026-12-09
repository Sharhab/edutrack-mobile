import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

type Sale = {
  _id: string; receiptNumber: string;
  items: Array<{ name: string; sku?: string; quantity: number; unitPrice: number; lineTotal: number }>;
  subtotal: number; discount: number; total: number; amountPaid: number; balanceDue: number;
  paymentStatus: "paid" | "partial" | "unpaid"; status?: "completed" | "voided" | "refunded";
  customer?: { name?: string; phone?: string }; createdAt: string;
};
type PaymentFilter = "all" | "paid" | "partial" | "unpaid";
const money=(value:number)=>new Intl.NumberFormat("en-NG",{style:"currency",currency:"NGN",maximumFractionDigits:2}).format(Number(value||0));
const escapeHtml=(value:unknown)=>String(value??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");

export function BusinessSalesScreen(){
 const {businessId}=useLocalSearchParams<{businessId:string}>();
 const router=useRouter();
 const [sales,setSales]=useState<Sale[]>([]);
 const [selected,setSelected]=useState<Sale|null>(null);
 const [search,setSearch]=useState("");
 const [paymentFilter,setPaymentFilter]=useState<PaymentFilter>("all");
 const [loading,setLoading]=useState(true);
 const [refreshing,setRefreshing]=useState(false);
 const [sharing,setSharing]=useState(false);
 const [error,setError]=useState("");

 const load=useCallback(async(refresh=false)=>{
  if(!businessId)return;
  if(refresh)setRefreshing(true);else setLoading(true);
  setError("");
  try{
   const token=await sessionStorage.getToken();if(!token)throw new Error("Please sign in again.");
   const rows=await apiRequest<Sale[]>(`/businesses/${encodeURIComponent(businessId)}/sales?limit=100`,{token});
   setSales(rows);
  }catch(cause){setError(cause instanceof Error?cause.message:"Unable to load sales history.");}
  finally{setLoading(false);setRefreshing(false);}
 },[businessId]);
 useEffect(()=>{void load();},[load]);

 const filtered=useMemo(()=>sales.filter((sale)=>{
  const term=search.trim().toLowerCase();
  const matches=!term||[sale.receiptNumber,sale.customer?.name||"",sale.customer?.phone||"",...sale.items.map((item)=>item.name)].some((value)=>value.toLowerCase().includes(term));
  return matches&&(paymentFilter==="all"||sale.paymentStatus===paymentFilter);
 }),[sales,search,paymentFilter]);
 const totals=filtered.reduce((acc,sale)=>({total:acc.total+sale.total,paid:acc.paid+sale.amountPaid,balance:acc.balance+sale.balanceDue}),{total:0,paid:0,balance:0});

 async function shareReceipt(sale:Sale){
  setSharing(true);setError("");
  try{
   const rows=sale.items.map((item)=>`<tr><td>${escapeHtml(item.name)}</td><td>${item.quantity}</td><td>${money(item.unitPrice)}</td><td>${money(item.lineTotal)}</td></tr>`).join("");
   const html=`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"/><style>body{font-family:Arial,sans-serif;color:#172B3A;padding:24px}h1{text-align:center;color:#075985}table{width:100%;border-collapse:collapse;margin-top:22px}th,td{padding:9px 5px;border-bottom:1px solid #ddd;text-align:left;font-size:12px}.totals{margin:20px 0 0 auto;max-width:260px}.line{display:flex;justify-content:space-between;padding:5px 0;font-size:13px}.grand{font-weight:bold;font-size:17px;border-top:1px solid #94a3b8;padding-top:10px}</style></head><body><h1>SALES RECEIPT</h1><p>EduTrack Business · ${escapeHtml(sale.receiptNumber)}</p><p>${escapeHtml(new Date(sale.createdAt).toLocaleString())}</p><p>Customer: ${escapeHtml(sale.customer?.name||"Walk-in customer")}<br/>Phone: ${escapeHtml(sale.customer?.phone||"—")}</p><table><thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><div class="totals"><div class="line"><span>Subtotal</span><span>${money(sale.subtotal)}</span></div><div class="line"><span>Discount</span><span>-${money(sale.discount)}</span></div><div class="line grand"><span>Total</span><span>${money(sale.total)}</span></div><div class="line"><span>Paid</span><span>${money(sale.amountPaid)}</span></div><div class="line"><span>Balance due</span><span>${money(sale.balanceDue)}</span></div><div class="line"><span>Status</span><strong>${escapeHtml(sale.paymentStatus)}</strong></div></div></body></html>`;
   const file=await Print.printToFileAsync({html});
   if(!(await Sharing.isAvailableAsync()))throw new Error("Sharing is not available on this device.");
   await Sharing.shareAsync(file.uri,{mimeType:"application/pdf",dialogTitle:"Share sales receipt"});
  }catch(cause){setError(cause instanceof Error?cause.message:"Unable to prepare receipt.");}
  finally{setSharing(false);}
 }

 return <ScrollView style={styles.screen} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>void load(true)}/>}>
  <Pressable onPress={()=>router.back()}><Text style={styles.back}>‹ Business workspace</Text></Pressable>
  <Text style={styles.eyebrow}>BUSINESS TRANSACTIONS</Text><Text style={styles.title}>Sales history</Text><Text style={styles.subtitle}>Search receipts, review payments and outstanding balances.</Text>
  <Pressable onPress={()=>router.push(`/(admin)/businesses/${businessId}/pos` as never)} style={styles.primary}><Text style={styles.primaryText}>＋ Open Point of Sale</Text></Pressable>
  {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
  <View style={styles.metrics}><View style={styles.metric}><Text style={styles.metricLabel}>Sales total</Text><Text style={styles.metricValue}>{money(totals.total)}</Text></View><View style={styles.metric}><Text style={styles.metricLabel}>Collected</Text><Text style={styles.metricValue}>{money(totals.paid)}</Text></View><View style={styles.metric}><Text style={styles.metricLabel}>Outstanding</Text><Text style={styles.balance}>{money(totals.balance)}</Text></View></View>
  <View style={styles.panel}><TextInput value={search} onChangeText={setSearch} style={styles.input} placeholder="Search receipt, customer, phone or product" placeholderTextColor="#94A3B8"/><Text style={styles.label}>Payment status</Text><View style={styles.chips}>{([{value:"all",label:"All"},{value:"paid",label:"Paid"},{value:"partial",label:"Partial"},{value:"unpaid",label:"Unpaid"}] as const).map((item)=><Pressable key={item.value} onPress={()=>setPaymentFilter(item.value)} style={[styles.chip,paymentFilter===item.value&&styles.chipActive]}><Text style={[styles.chipText,paymentFilter===item.value&&styles.chipTextActive]}>{item.label}</Text></Pressable>)}</View><Text style={styles.meta}>Showing {filtered.length} of {sales.length} loaded sales (latest 100)</Text></View>
  {loading&&!sales.length?<ActivityIndicator color="#0B6E99" style={styles.loader}/>:filtered.length?filtered.map((sale)=><Pressable key={sale._id} onPress={()=>setSelected(sale)} style={styles.saleCard}><View style={styles.saleHead}><View style={styles.flex}><Text style={styles.receipt}>{sale.receiptNumber}</Text><Text style={styles.meta}>{new Date(sale.createdAt).toLocaleString()}</Text></View><Text style={[styles.status,sale.paymentStatus==="paid"?styles.paid:sale.paymentStatus==="partial"?styles.partial:styles.unpaid]}>{sale.paymentStatus.toUpperCase()}</Text></View><Text style={styles.customer}>{sale.customer?.name||"Walk-in customer"}</Text><Text style={styles.meta}>{sale.items.length} line items · {sale.customer?.phone||"No phone"}</Text><View style={styles.saleFoot}><Text style={styles.saleTotal}>{money(sale.total)}</Text><Text style={styles.meta}>Paid {money(sale.amountPaid)} · Due {money(sale.balanceDue)}</Text></View><Text style={styles.view}>View receipt details →</Text></Pressable>):<View style={styles.empty}><Text style={styles.emptyTitle}>No sales found</Text><Text style={styles.meta}>Try another search or complete a sale from Point of Sale.</Text></View>}
  {selected&&<View style={styles.detail}><View style={styles.detailHead}><View style={styles.flex}><Text style={styles.eyebrow}>SALE RECEIPT</Text><Text style={styles.titleSmall}>{selected.receiptNumber}</Text></View><Pressable onPress={()=>setSelected(null)}><Text style={styles.close}>Close</Text></Pressable></View><Text style={styles.meta}>{new Date(selected.createdAt).toLocaleString()} · {selected.paymentStatus.toUpperCase()}</Text><Text style={styles.customer}>{selected.customer?.name||"Walk-in customer"}</Text>{selected.items.map((item,index)=><View key={`${selected._id}-${index}`} style={styles.itemRow}><View style={styles.flex}><Text style={styles.productName}>{item.name}</Text><Text style={styles.meta}>{item.quantity} × {money(item.unitPrice)}</Text></View><Text style={styles.summaryValue}>{money(item.lineTotal)}</Text></View>)}<View style={styles.totals}><View style={styles.summaryLine}><Text style={styles.meta}>Subtotal</Text><Text style={styles.summaryValue}>{money(selected.subtotal)}</Text></View><View style={styles.summaryLine}><Text style={styles.meta}>Discount</Text><Text style={styles.summaryValue}>−{money(selected.discount)}</Text></View><View style={styles.summaryLine}><Text style={styles.totalLabel}>Total</Text><Text style={styles.totalValue}>{money(selected.total)}</Text></View><View style={styles.summaryLine}><Text style={styles.meta}>Paid</Text><Text style={styles.summaryValue}>{money(selected.amountPaid)}</Text></View><View style={styles.summaryLine}><Text style={styles.meta}>Balance due</Text><Text style={styles.balance}>{money(selected.balanceDue)}</Text></View></View><Pressable disabled={sharing} onPress={()=>void shareReceipt(selected)} style={styles.primary}>{sharing?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.primaryText}>Share / print receipt (PDF)</Text>}</Pressable></View>}
 </ScrollView>;
}

const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:"#F3F7FB"},content:{padding:18,paddingTop:52,paddingBottom:48},back:{color:"#0B6E99",fontSize:12,fontWeight:"900",marginBottom:18},eyebrow:{color:"#0B6E99",fontSize:10,fontWeight:"900",letterSpacing:1},title:{color:"#142B3A",fontSize:26,fontWeight:"900",marginTop:6},subtitle:{color:"#64748B",fontSize:12,lineHeight:18,marginTop:5},titleSmall:{color:"#142B3A",fontSize:18,fontWeight:"900",marginTop:4},
 primary:{backgroundColor:"#0B6E99",borderRadius:10,padding:13,alignItems:"center",marginTop:15},primaryText:{color:"#FFFFFF",fontSize:12,fontWeight:"900"},panel:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E2EAF0",borderRadius:13,padding:13,marginTop:14},input:{borderWidth:1,borderColor:"#CBD5E1",borderRadius:9,padding:12,color:"#1E293B",fontSize:12},label:{color:"#475569",fontSize:11,fontWeight:"800",marginTop:13,marginBottom:7},
 chips:{flexDirection:"row",flexWrap:"wrap",gap:7},chip:{borderWidth:1,borderColor:"#D7E2EA",borderRadius:9,paddingHorizontal:11,paddingVertical:8},chipActive:{backgroundColor:"#075985",borderColor:"#075985"},chipText:{color:"#334155",fontSize:10,fontWeight:"800"},chipTextActive:{color:"#FFFFFF"},meta:{color:"#64748B",fontSize:10,marginTop:5},
 metrics:{flexDirection:"row",gap:7,marginTop:15},metric:{flex:1,minWidth:0,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E2EAF0",borderRadius:11,padding:10},metricLabel:{color:"#64748B",fontSize:9,fontWeight:"800"},metricValue:{color:"#075985",fontSize:13,fontWeight:"900",marginTop:7},balance:{color:"#B45309",fontSize:12,fontWeight:"900"},
 saleCard:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E2EAF0",borderRadius:12,padding:13,marginTop:10},saleHead:{flexDirection:"row",alignItems:"center",gap:8},flex:{flex:1,minWidth:0},receipt:{color:"#075985",fontSize:13,fontWeight:"900"},status:{fontSize:9,fontWeight:"900",paddingHorizontal:8,paddingVertical:5,borderRadius:12,overflow:"hidden"},paid:{backgroundColor:"#DCFCE7",color:"#166534"},partial:{backgroundColor:"#FEF3C7",color:"#92400E"},unpaid:{backgroundColor:"#FEE2E2",color:"#991B1B"},customer:{color:"#1E293B",fontSize:12,fontWeight:"800",marginTop:10},saleFoot:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:6,marginTop:11},saleTotal:{color:"#075985",fontSize:16,fontWeight:"900"},view:{color:"#0B6E99",fontSize:10,fontWeight:"900",marginTop:10},
 detail:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#B8D9E8",borderRadius:14,padding:15,marginTop:16},detailHead:{flexDirection:"row",alignItems:"center",marginBottom:7},close:{color:"#075985",fontSize:12,fontWeight:"900"},itemRow:{flexDirection:"row",alignItems:"center",gap:8,paddingVertical:10,borderBottomWidth:1,borderBottomColor:"#EDF2F6"},productName:{color:"#1E293B",fontSize:12,fontWeight:"800"},summaryValue:{color:"#334155",fontSize:11,fontWeight:"800"},totals:{marginTop:12,borderTopWidth:1,borderTopColor:"#E2EAF0",paddingTop:8},summaryLine:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",paddingVertical:6},totalLabel:{color:"#142B3A",fontSize:13,fontWeight:"900"},totalValue:{color:"#075985",fontSize:17,fontWeight:"900"},empty:{backgroundColor:"#FFFFFF",borderRadius:12,padding:18,marginTop:12},emptyTitle:{color:"#1E293B",fontSize:14,fontWeight:"900"},loader:{marginTop:25},error:{color:"#B91C1C",backgroundColor:"#FEE2E2",borderRadius:9,padding:11,fontSize:11,marginTop:12}
});
