import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type BusinessType = "general" | "uniform_shop" | "bookshop" | "canteen" | "clinic" | "pharmacy" | "printing" | "other";
type Business = { _id: string; name: string; businessType: BusinessType; description?: string; ownershipType: "school_owned" | "independent"; currency?: string; status: string };
const TYPES: Array<{value:BusinessType;label:string}> = [
 {value:"general",label:"General business"},{value:"uniform_shop",label:"Uniform shop"},{value:"bookshop",label:"Bookshop"},
 {value:"canteen",label:"Canteen"},{value:"clinic",label:"Clinic"},{value:"pharmacy",label:"Pharmacy"},
 {value:"printing",label:"Printing"},{value:"other",label:"Other"}
];

export function BusinessDirectoryScreen() {
 const router=useRouter();
 const [rows,setRows]=useState<Business[]>([]);
 const [loading,setLoading]=useState(true);
 const [refreshing,setRefreshing]=useState(false);
 const [showForm,setShowForm]=useState(false);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState("");
 const [name,setName]=useState("");
 const [businessType,setBusinessType]=useState<BusinessType>("general");
 const [ownershipType,setOwnershipType]=useState<"school_owned"|"independent">("school_owned");
 const [description,setDescription]=useState("");

 const load=useCallback(async(refresh=false)=>{
  if(refresh)setRefreshing(true);else setLoading(true);
  setError("");
  try{
   const token=await sessionStorage.getToken();
   if(!token)throw new Error("Please sign in again.");
   setRows(await apiRequest<Business[]>("/businesses",{token}));
  }catch(cause){setError(cause instanceof Error?cause.message:"Unable to load business workspaces.");}
  finally{setLoading(false);setRefreshing(false);}
 },[]);
 useEffect(()=>{void load();},[load]);

 async function create(){
  setError("");
  if(name.trim().length<2){setError("Business name must contain at least 2 characters.");return;}
  setSaving(true);
  try{
   const token=await sessionStorage.getToken();
   if(!token)throw new Error("Please sign in again.");
   const created=await apiRequest<Business>("/businesses",{method:"POST",token,body:{name:name.trim(),businessType,ownershipType,description:description.trim(),currency:"NGN"}});
   setName("");setDescription("");setBusinessType("general");setOwnershipType("school_owned");setShowForm(false);
   await load();
   if(created?._id)router.push(`/(admin)/businesses/${created._id}` as never);
  }catch(cause){setError(cause instanceof Error?cause.message:"Unable to create this business.");}
  finally{setSaving(false);}
 }

 return <ScrollView style={styles.screen} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>void load(true)}/>}>
  <Text style={styles.brand}>EduTrack · Business</Text>
  <View style={styles.hero}>
   <Text style={styles.eyebrow}>SEPARATE BUSINESS WORKSPACES</Text>
   <Text style={styles.title}>Your businesses</Text>
   <Text style={styles.subtitle}>Manage school-owned or independent businesses separately from school fee collection.</Text>
   <Pressable onPress={()=>setShowForm(v=>!v)} style={styles.primary}><Text style={styles.primaryText}>{showForm?"Close form":"+ Add business"}</Text></Pressable>
  </View>
  {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
  {showForm&&<View style={styles.card}>
   <Text style={styles.section}>Create a business</Text>
   <Text style={styles.label}>Business name</Text>
   <TextInput value={name} onChangeText={setName} style={styles.input} maxLength={120} placeholder="e.g. School Uniform Shop"/>
   <Text style={styles.label}>Business type</Text>
   <View style={styles.chips}>{TYPES.map(t=><Pressable key={t.value} onPress={()=>setBusinessType(t.value)} style={[styles.chip,businessType===t.value&&styles.chipActive]}><Text style={[styles.chipText,businessType===t.value&&styles.chipTextActive]}>{t.label}</Text></Pressable>)}</View>
   <Text style={styles.label}>Ownership</Text>
   <View style={styles.chips}>
    {([{value:"school_owned",label:"School owned"},{value:"independent",label:"Independent"}] as const).map(t=><Pressable key={t.value} onPress={()=>setOwnershipType(t.value)} style={[styles.chip,ownershipType===t.value&&styles.chipActive]}><Text style={[styles.chipText,ownershipType===t.value&&styles.chipTextActive]}>{t.label}</Text></Pressable>)}
   </View>
   <Text style={styles.label}>Description (optional)</Text>
   <TextInput value={description} onChangeText={setDescription} style={[styles.input,styles.multiline]} multiline maxLength={1000} placeholder="What does this business sell or provide?"/>
   <Pressable disabled={saving} onPress={()=>void create()} style={[styles.primary,saving&&styles.disabled]}>{saving?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.primaryText}>Create business</Text>}</Pressable>
  </View>}
  <View style={styles.sectionHeader}><Text style={styles.section}>Business workspaces ({rows.length})</Text><Pressable onPress={()=>void load(true)}><Text style={styles.refresh}>Refresh</Text></Pressable></View>
  {loading&&!rows.length?<ActivityIndicator color="#0B6E99" size="large" style={{marginTop:30}}/>:rows.length?rows.map(b=><Pressable key={b._id} onPress={()=>router.push(`/(admin)/businesses/${b._id}` as never)} style={styles.card}>
   <View style={styles.cardTop}><Text style={styles.businessName}>{b.name}</Text><Text style={[styles.status,b.status==="active"?styles.active:styles.inactive]}>{b.status}</Text></View>
   <Text style={styles.meta}>{TYPES.find(t=>t.value===b.businessType)?.label??b.businessType} · {b.currency??"NGN"}</Text>
   {!!b.description&&<Text style={styles.description}>{b.description}</Text>}
   <Text style={styles.open}>Open workspace →</Text>
  </Pressable>):<View style={styles.empty}><Text style={styles.emptyTitle}>No businesses yet</Text><Text style={styles.meta}>Create your first business to manage products, inventory, sales and expenses.</Text></View>}
 </ScrollView>;
}

const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:"#F3F7FB"},content:{padding:18,paddingTop:52,paddingBottom:44},
 brand:{color:"#0B6E99",fontSize:15,fontWeight:"900"},hero:{backgroundColor:"#075985",borderRadius:17,padding:18,marginTop:18},
 eyebrow:{color:"#BAE6FD",fontSize:9,fontWeight:"900",letterSpacing:1},title:{color:"#FFFFFF",fontSize:26,fontWeight:"900",marginTop:8},
 subtitle:{color:"#E0F2FE",fontSize:12,lineHeight:19,marginTop:6},primary:{backgroundColor:"#0B6E99",borderRadius:10,padding:13,alignItems:"center",marginTop:15},
 primaryText:{color:"#FFFFFF",fontSize:12,fontWeight:"900"},card:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E2EAF0",borderRadius:13,padding:15,marginTop:12},
 sectionHeader:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:24},section:{color:"#142B3A",fontSize:15,fontWeight:"900"},
 label:{color:"#475569",fontSize:11,fontWeight:"800",marginTop:13,marginBottom:6},input:{borderWidth:1,borderColor:"#CBD5E1",borderRadius:9,padding:11,color:"#1E293B",fontSize:12},
 multiline:{minHeight:72,textAlignVertical:"top"},chips:{flexDirection:"row",flexWrap:"wrap",gap:7},chip:{borderWidth:1,borderColor:"#D7E2EA",borderRadius:9,paddingHorizontal:10,paddingVertical:8},
 chipActive:{backgroundColor:"#DFF2FA",borderColor:"#0B6E99"},chipText:{color:"#475569",fontSize:10,fontWeight:"700"},chipTextActive:{color:"#075985"},
 cardTop:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:8},businessName:{color:"#1E293B",fontSize:15,fontWeight:"900",flex:1},
 status:{fontSize:9,fontWeight:"900",textTransform:"capitalize",paddingHorizontal:9,paddingVertical:5,borderRadius:20,overflow:"hidden"},
 active:{color:"#166534",backgroundColor:"#DCFCE7"},inactive:{color:"#92400E",backgroundColor:"#FEF3C7"},
 meta:{color:"#64748B",fontSize:10,marginTop:6},description:{color:"#475569",fontSize:11,lineHeight:17,marginTop:10},open:{color:"#0B6E99",fontSize:11,fontWeight:"900",marginTop:14},
 refresh:{color:"#0B6E99",fontSize:11,fontWeight:"900"},empty:{backgroundColor:"#FFFFFF",borderRadius:13,padding:18,marginTop:12},emptyTitle:{color:"#1E293B",fontSize:14,fontWeight:"900"},
 error:{color:"#B91C1C",backgroundColor:"#FEE2E2",borderRadius:9,padding:10,marginTop:14,fontSize:12},disabled:{opacity:.55}
});
