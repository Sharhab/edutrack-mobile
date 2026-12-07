import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type Business={_id:string;name:string;businessType:string;description?:string;currency?:string;status:string};
type Summary={sales?:{total?:number;count?:number;unitsSold?:number};grossProfit?:number;expenses?:{total?:number;count?:number};operatingProfit?:number;purchases?:{receivedTotal?:number;count?:number};inventory?:{unitsInStock?:number;productCount?:number}};
const NAV=[
 {label:"Products",description:"Items, prices and categories",path:"products"},
 {label:"Inventory",description:"Stock levels and movement history",path:"inventory"},
 {label:"Point of Sale",description:"Sell products and issue receipts",path:"pos"},
 {label:"Sales",description:"Sales records and payment status",path:"sales"},
 {label:"Purchases",description:"Supplier purchases and goods receiving",path:"purchases"},
 {label:"Suppliers",description:"Supplier contacts",path:"suppliers"},
 {label:"Expenses",description:"Business operating costs",path:"expenses"},
 {label:"Reports",description:"Sales, profit and stock summaries",path:"reports"},
 {label:"Staff",description:"Business roles and access",path:"staff"}
];
const money=(value:number|undefined,currency="NGN")=>{try{return new Intl.NumberFormat("en-NG",{style:"currency",currency,maximumFractionDigits:2}).format(Number(value??0));}catch{return `₦${Number(value??0).toLocaleString()}`;}};

export function BusinessDashboardScreen(){
 const {businessId}=useLocalSearchParams<{businessId:string}>();
 const router=useRouter();
 const [business,setBusiness]=useState<Business|null>(null);
 const [summary,setSummary]=useState<Summary|null>(null);
 const [loading,setLoading]=useState(true);
 const [refreshing,setRefreshing]=useState(false);
 const [error,setError]=useState("");
 const load=useCallback(async(refresh=false)=>{
  if(!businessId)return;
  if(refresh)setRefreshing(true);else setLoading(true);
  setError("");
  try{
   const token=await sessionStorage.getToken();if(!token)throw new Error("Please sign in again.");
   const [b,s]=await Promise.all([
    apiRequest<Business>(`/businesses/${encodeURIComponent(businessId)}`,{token}),
    apiRequest<Summary>(`/businesses/${encodeURIComponent(businessId)}/reports/summary`,{token})
   ]);
   setBusiness(b);setSummary(s);
  }catch(cause){setError(cause instanceof Error?cause.message:"Unable to load this business workspace.");}
  finally{setLoading(false);setRefreshing(false);}
 },[businessId]);
 useEffect(()=>{void load();},[load]);
 const cards=[
  {label:"Sales",value:money(summary?.sales?.total,business?.currency),detail:`${summary?.sales?.count??0} completed sales`},
  {label:"Gross profit",value:money(summary?.grossProfit,business?.currency),detail:"Sales less cost of goods sold"},
  {label:"Operating expenses",value:money(summary?.expenses?.total,business?.currency),detail:`${summary?.expenses?.count??0} recorded expenses`},
  {label:"Operating profit",value:money(summary?.operatingProfit,business?.currency),detail:"Gross profit less expenses"},
  {label:"Stock quantity",value:String(summary?.inventory?.unitsInStock??0),detail:`${summary?.inventory?.productCount??0} inventory balances`},
  {label:"Received purchases",value:money(summary?.purchases?.receivedTotal,business?.currency),detail:`${summary?.purchases?.count??0} received purchases`}
 ];
 if(loading&&!business)return <View style={styles.center}><ActivityIndicator size="large" color="#0B6E99"/></View>;
 return <ScrollView style={styles.screen} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>void load(true)}/>}>
  <Pressable onPress={()=>router.back()}><Text style={styles.back}>‹ All businesses</Text></Pressable>
  {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
  {business&&<>
   <Text style={styles.brand}>EduTrack · Business workspace</Text>
   <View style={styles.hero}><Text style={styles.title}>{business.name}</Text><Text style={styles.subtitle}>{business.description||"Manage products, inventory, sales and business finances."}</Text><Text style={styles.status}>{business.status} · {business.currency||"NGN"}</Text></View>
   <Text style={styles.section}>Business overview</Text>
   <View style={styles.metrics}>{cards.map(card=><View key={card.label} style={styles.metric}><Text style={styles.metricLabel}>{card.label}</Text><Text style={styles.metricValue}>{card.value}</Text><Text style={styles.detail}>{card.detail}</Text></View>)}</View>
   <Text style={styles.section}>Manage this business</Text>
   {NAV.map(item=><Pressable key={item.path} onPress={()=>router.push(`/(admin)/businesses/${businessId}/${item.path}` as never)} style={styles.link}><Text style={styles.linkTitle}>{item.label}</Text><Text style={styles.linkDescription}>{item.description}</Text><Text style={styles.arrow}>Open →</Text></Pressable>)}
  </>}
 </ScrollView>;
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:"#F3F7FB"},content:{padding:18,paddingTop:52,paddingBottom:44},center:{flex:1,alignItems:"center",justifyContent:"center"},
 back:{color:"#0B6E99",fontSize:12,fontWeight:"900",marginBottom:18},brand:{color:"#0B6E99",fontSize:14,fontWeight:"900"},
 hero:{backgroundColor:"#075985",borderRadius:17,padding:18,marginTop:14},title:{color:"#FFFFFF",fontSize:25,fontWeight:"900"},
 subtitle:{color:"#E0F2FE",fontSize:12,lineHeight:19,marginTop:7},status:{color:"#BAE6FD",fontSize:10,fontWeight:"900",marginTop:12,textTransform:"capitalize"},
 section:{color:"#142B3A",fontSize:16,fontWeight:"900",marginTop:24,marginBottom:10},metrics:{flexDirection:"row",flexWrap:"wrap",gap:8},
 metric:{flexGrow:1,minWidth:"46%",backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E2EAF0",borderRadius:12,padding:12},
 metricLabel:{color:"#64748B",fontSize:10,fontWeight:"700"},metricValue:{color:"#0B6E99",fontSize:19,fontWeight:"900",marginTop:7},
 detail:{color:"#94A3B8",fontSize:9,marginTop:5},link:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E2EAF0",borderRadius:11,padding:14,marginBottom:8},
 linkTitle:{color:"#1E293B",fontSize:13,fontWeight:"900"},linkDescription:{color:"#64748B",fontSize:10,marginTop:4},arrow:{color:"#0B6E99",fontSize:10,fontWeight:"900",marginTop:9},
 error:{color:"#B91C1C",backgroundColor:"#FEE2E2",borderRadius:9,padding:10,marginBottom:12,fontSize:12}
});
