import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type SchoolClass = { _id: string; name: string; level?: string; code?: string; capacity?: number; isActive?: boolean };
type ClassRow = { name: string; level: string; code: string; capacity: string; isActive: boolean };
type ReviewRow = { rowNumber: number; value: ClassRow; issues: string[]; existing?: SchoolClass };
type BulkResult = { total?: number; created?: number; updated?: number; failed?: number; results?: Array<{ name: string; action: string; error?: string }> };
const SAMPLE = "Class Name\tLevel\tCode / Arm\tCapacity\tStatus\nJSS 1A\tJunior Secondary\tA\t40\tActive\nJSS 1B\tJunior Secondary\tB\t40\tActive\nSSS 1A\tSenior Secondary\tA\t35\tActive";
const EMPTY: ClassRow = { name: "", level: "", code: "", capacity: "40", isActive: true };
const ALIASES: Record<string, keyof ClassRow> = { name:"name",classname:"name",class:"name",level:"level",classlevel:"level",code:"code",classcode:"code",arm:"code",classarm:"code",capacity:"capacity",studentcapacity:"capacity",status:"isActive",isactive:"isActive" };
const keyOf = (v:string) => v.toLowerCase().trim().replace(/[^a-z0-9]/g,"");
function parseMatrix(source:string) {
 const first=source.split(/\r?\n/,1)[0]??"";const delimiter=first.includes("\t")?"\t":first.includes(";")&&!first.includes(",")?";":",";
 const out:string[][]=[];let row:string[]=[];let field="";let quoted=false;
 for(let i=0;i<source.length;i++){const c=source[i];if(quoted){if(c==='"'&&source[i+1]==='"'){field+='"';i++;}else if(c==='"')quoted=false;else field+=c;}else if(c==='"')quoted=true;else if(c===delimiter){row.push(field.trim());field="";}else if(c==="\n"||c==="\r"){if(c==="\r"&&source[i+1]==="\n")i++;row.push(field.trim());field="";if(row.some(Boolean))out.push(row);row=[];}else field+=c;}
 row.push(field.trim());if(row.some(Boolean))out.push(row);if(quoted)throw new Error("Unclosed quoted field in pasted data.");return out;
}
function parseClasses(source:string,existing:SchoolClass[]):ReviewRow[] {
 const matrix=parseMatrix(source);if(matrix.length<2)throw new Error("Paste a header row and at least one class.");
 const h=matrix.slice(0,10).findIndex(r=>r.some(v=>["name","classname","class"].includes(keyOf(v))));
 if(h<0)throw new Error("Could not detect a Class Name column.");
 const headers=matrix[h].map(v=>ALIASES[keyOf(v)]);if(!headers.includes("name"))throw new Error("Class Name is required.");
 const names=new Set<string>();
 return matrix.slice(h+1).filter(r=>r.some(Boolean)).map((cells,index)=>{
  const raw:Partial<Record<keyof ClassRow,string>>={};headers.forEach((field,i)=>{if(field)raw[field]=cells[i]??"";});
  const name=(raw.name||"").trim();const level=(raw.level||"").trim();
  const capacity=(raw.capacity||"40").trim();const status=(raw.isActive||"active").trim().toLowerCase();
  const value:ClassRow={name,level,code:(raw.code||"").trim(),capacity,isActive:!["inactive","false","0","no"].includes(status)};
  const issues:string[]=[];if(name.length<2||name.length>100)issues.push("Class name must contain 2–100 characters.");
  if(!level||level.length>50)issues.push("Level is required (maximum 50 characters).");
  const n=Number(capacity);if(!Number.isInteger(n)||n<0||n>10000)issues.push("Capacity must be a whole number from 0 to 10000.");
  if(value.code.length>30)issues.push("Code cannot exceed 30 characters.");
  const k=keyOf(name);if(k&&names.has(k))issues.push("Duplicate class name in this import.");if(k)names.add(k);
  const matches=existing.filter(c=>keyOf(c.name)===k);if(matches.length>1)issues.push("More than one existing class has this name; resolve the duplicate in the school records.");
  return {rowNumber:h+index+2,value,issues,existing:matches[0]};
 });
}
export function ClassBulkImportScreen() {
 const [existing,setExisting]=useState<SchoolClass[]>([]);const [paste,setPaste]=useState("");const [rows,setRows]=useState<ReviewRow[]>([]);
 const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);const [error,setError]=useState("");const [message,setMessage]=useState("");const [result,setResult]=useState<BulkResult|null>(null);
 const load=useCallback(async()=>{try{const token=await sessionStorage.getToken();if(!token)throw new Error("Please sign in again.");setExisting(await apiRequest<SchoolClass[]>("/classes",{token}));}catch(e){setError(e instanceof Error?e.message:"Unable to load classes.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 const ready=useMemo(()=>rows.filter(r=>!r.issues.length),[rows]);
 const update=(index:number,patch:Partial<ClassRow>)=>setRows(current=>current.map((r,i)=>{if(i!==index)return r;const value={...r.value,...patch};const issues:string[]=[];if(value.name.trim().length<2||value.name.trim().length>100)issues.push("Class name must contain 2–100 characters.");if(!value.level.trim()||value.level.trim().length>50)issues.push("Level is required.");const n=Number(value.capacity);if(!Number.isInteger(n)||n<0||n>10000)issues.push("Capacity must be a whole number from 0 to 10000.");if(value.code.length>30)issues.push("Code cannot exceed 30 characters.");return {...r,value,issues};}));
 const analyze=()=>{setError("");setMessage("");setResult(null);try{const parsed=parseClasses(paste,existing);setRows(parsed);setMessage(`Detected ${parsed.length} class(es): ${parsed.filter(r=>!r.issues.length).length} ready, ${parsed.filter(r=>r.issues.length).length} need attention. Existing classes are marked for update.`);}catch(e){setRows([]);setError(e instanceof Error?e.message:"Unable to analyze class data.");}};
 const submit=async()=>{if(!ready.length){setError("Correct at least one class row before importing.");return;}setSaving(true);setError("");setResult(null);try{const token=await sessionStorage.getToken();if(!token)throw new Error("Please sign in again.");const data=await apiRequest<BulkResult>("/classes/bulk-upsert",{method:"POST",token,body:{classes:ready.map(({value:v})=>({...v,name:v.name.trim(),level:v.level.trim(),code:v.code.trim(),capacity:Number(v.capacity)}))}});setResult(data);setMessage(`Import finished · Created ${data.created??0} · Updated ${data.updated??0} · Failed ${data.failed??0}.`);setRows([]);setPaste("");await load();}catch(e){setError(e instanceof Error?e.message:"Class import failed.");}finally{setSaving(false);}};
 return <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
  <Text style={styles.brand}>EduTrack</Text><Text style={styles.title}>Smart class bulk import</Text><Text style={styles.subtitle}>Paste copied Excel rows or CSV. Match existing classes, validate levels and capacity, then review before saving.</Text>
  {!!error&&<Text style={styles.error}>{error}</Text>}{!!message&&<Text style={styles.success}>{message}</Text>}
  {loading?<ActivityIndicator color="#0B6E99" style={{marginTop:28}}/>:<>
   <View style={styles.help}><Text style={styles.helpTitle}>Recognized columns</Text><Text style={styles.helpText}>Class Name / Class / Name · Level / Class Level · Code / Arm · Capacity / Student Capacity · Status / Is Active.</Text><Text style={styles.helpText}>New classes receive the school&apos;s current academic session and term. Existing classes keep their existing academic assignments. Matching class names are updates, not duplicates.</Text></View>
   <View style={styles.actions}><Pressable onPress={()=>{setPaste(SAMPLE);setRows([]);setResult(null);}}><Text style={styles.link}>Load sample</Text></Pressable><Pressable onPress={()=>{setPaste("");setRows([]);setResult(null);setMessage("");setError("");}}><Text style={styles.muted}>Clear</Text></Pressable></View>
   <Text style={styles.label}>Paste class spreadsheet</Text><TextInput value={paste} onChangeText={v=>{setPaste(v);setRows([]);setResult(null);}} multiline autoCapitalize="none" style={styles.textarea} placeholder={SAMPLE}/>
   <Pressable disabled={!paste.trim()} onPress={analyze} style={styles.analyze}><Text style={styles.analyzeText}>Analyze & preview classes</Text></Pressable>
   {!!rows.length&&<><Text style={styles.section}>Review {rows.length} classes</Text><View style={styles.stats}><View style={styles.stat}><Text style={styles.statNumber}>{ready.length}</Text><Text style={styles.meta}>Ready</Text></View><View style={styles.stat}><Text style={[styles.statNumber,{color:"#B45309"}]}>{rows.length-ready.length}</Text><Text style={styles.meta}>Needs attention</Text></View></View>
    {rows.map((r,i)=><View key={r.rowNumber} style={styles.row}><View style={styles.rowHeader}><Text style={styles.rowTitle}>Row {r.rowNumber} · {r.value.name||"Unnamed class"}</Text><Text style={[styles.tag,r.existing?styles.updateTag:styles.newTag]}>{r.existing?"UPDATE":"NEW"}</Text></View>
     <TextInput value={r.value.name} onChangeText={v=>update(i,{name:v})} style={styles.field} placeholder="Class name"/><TextInput value={r.value.level} onChangeText={v=>update(i,{level:v})} style={styles.field} placeholder="Level"/><View style={styles.pair}><TextInput value={r.value.code} onChangeText={v=>update(i,{code:v})} style={[styles.field,styles.half]} placeholder="Code / arm"/><TextInput value={r.value.capacity} onChangeText={v=>update(i,{capacity:v})} style={[styles.field,styles.half]} placeholder="Capacity" keyboardType="number-pad"/></View>
     <Pressable onPress={()=>update(i,{isActive:!r.value.isActive})} style={styles.toggle}><Text style={styles.toggleText}>Status: {r.value.isActive?"Active":"Inactive"} · Tap to change</Text></Pressable>
     {r.issues.map(issue=><Text key={issue} style={styles.issue}>• {issue}</Text>)}
    </View>)}
    <Pressable disabled={saving||!ready.length} onPress={()=>void submit()} style={[styles.submit,(saving||!ready.length)&&styles.disabled]}>{saving?<ActivityIndicator color="#fff"/>:<Text style={styles.submitText}>Import {ready.length} ready classes</Text>}</Pressable>
   </>}
   {!!result?.results?.length&&<View style={styles.row}><Text style={styles.rowTitle}>Import results</Text>{result.results.map((r,i)=><Text key={i} style={r.action==="failed"?styles.issue:styles.resultLine}>{r.name}: {r.action}{r.error?" · "+r.error:""}</Text>)}</View>}
  </>}
 </ScrollView>;
}
const styles=StyleSheet.create({screen:{flex:1,backgroundColor:"#F3F7FB"},content:{padding:20,paddingTop:54,paddingBottom:48},brand:{color:"#0B6E99",fontSize:17,fontWeight:"900"},title:{color:"#142B3A",fontSize:26,fontWeight:"900",marginTop:20},subtitle:{color:"#64748B",fontSize:13,lineHeight:20,marginTop:6},help:{backgroundColor:"#E8F4F8",borderRadius:11,padding:13,marginTop:18},helpTitle:{color:"#075985",fontSize:12,fontWeight:"900"},helpText:{color:"#376477",fontSize:10,lineHeight:16,marginTop:5},actions:{flexDirection:"row",justifyContent:"space-between",marginTop:12,marginBottom:6},link:{color:"#0B6E99",fontSize:12,fontWeight:"900"},muted:{color:"#64748B",fontSize:12,fontWeight:"800"},label:{color:"#334155",fontSize:11,fontWeight:"800",marginTop:12,marginBottom:6},textarea:{backgroundColor:"#fff",borderWidth:1,borderColor:"#CBD5E1",borderRadius:10,minHeight:160,padding:12,color:"#1E293B",fontSize:12,textAlignVertical:"top"},analyze:{backgroundColor:"#DFF2FA",borderRadius:10,padding:14,alignItems:"center",marginTop:10},analyzeText:{color:"#075985",fontWeight:"900"},section:{color:"#1E293B",fontSize:16,fontWeight:"900",marginTop:20},stats:{flexDirection:"row",gap:9,marginTop:8},stat:{flex:1,backgroundColor:"#fff",borderRadius:10,padding:12},statNumber:{color:"#047857",fontSize:22,fontWeight:"900"},meta:{color:"#64748B",fontSize:10},row:{backgroundColor:"#fff",borderWidth:1,borderColor:"#E2EAF0",borderRadius:12,padding:12,marginTop:10},rowHeader:{flexDirection:"row",justifyContent:"space-between",alignItems:"center"},rowTitle:{color:"#1E293B",fontSize:12,fontWeight:"900",marginBottom:6},tag:{fontSize:9,fontWeight:"900",padding:6,borderRadius:6},updateTag:{color:"#92400E",backgroundColor:"#FEF3C7"},newTag:{color:"#166534",backgroundColor:"#DCFCE7"},field:{backgroundColor:"#F8FAFC",borderWidth:1,borderColor:"#D9E2EC",borderRadius:8,padding:10,color:"#1E293B",fontSize:11,marginTop:6},pair:{flexDirection:"row",gap:7},half:{flex:1},toggle:{marginTop:8,padding:9,backgroundColor:"#E8F4F8",borderRadius:8},toggleText:{color:"#075985",fontSize:10,fontWeight:"800"},issue:{color:"#B45309",fontSize:10,marginTop:5},resultLine:{color:"#166534",fontSize:10,marginTop:5},submit:{backgroundColor:"#0B6E99",borderRadius:11,padding:16,alignItems:"center",marginTop:18},submitText:{color:"#fff",fontWeight:"900"},disabled:{opacity:.45},error:{color:"#B91C1C",backgroundColor:"#FEE2E2",borderRadius:9,padding:10,marginTop:14,fontSize:12},success:{color:"#166534",backgroundColor:"#DCFCE7",borderRadius:9,padding:10,marginTop:14,fontSize:12}});
