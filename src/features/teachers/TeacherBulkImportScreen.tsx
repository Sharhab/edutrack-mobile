import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { apiRequest } from "@/api/client";
import { sessionStorage } from "@/services/session";

type SchoolClass = { _id: string; name: string };
type TeacherRow = {
  firstName: string; middleName: string; lastName: string; email: string; phone: string;
  qualification: string; designation: string; classIds: string[]; gender: "male" | "female";
  address: string; dateOfBirth: string; maritalStatus: string; stateOfOrigin: string;
  lga: string; nationality: string; employmentDate: string;
  employmentType: "full_time" | "part_time" | "contract" | "visiting";
  emergencyName: string; emergencyPhone: string; bloodGroup: string; genotype: string;
  nin: string; status: "active" | "inactive";
};
type ReviewRow = { rowNumber: number; teacher: TeacherRow; issues: string[] };
type ResultRow = { row: number; email?: string | null; employeeId?: string; action: "created" | "updated" | "failed"; error?: string; temporaryPassword?: string };
type BulkResult = { total?: number; created?: number; updated?: number; failed?: number; results?: ResultRow[] };

const EMPTY: TeacherRow = { firstName:"", middleName:"", lastName:"", email:"", phone:"", qualification:"", designation:"", classIds:[], gender:"male", address:"", dateOfBirth:"", maritalStatus:"", stateOfOrigin:"", lga:"", nationality:"Nigerian", employmentDate:"", employmentType:"full_time", emergencyName:"", emergencyPhone:"", bloodGroup:"", genotype:"", nin:"", status:"active" };
const SAMPLE = "First Name\tMiddle Name\tLast Name\tEmail\tPhone\tQualification\tDesignation\tGender\tDOB\tClass\tState of Origin\tEmployment Type\nAmina\tHauwa\tYusuf\tamina@example.com\t08012345678\tB.Ed\tTeacher\tFemale\t12/04/1990\tPrimary 1\tKano\tFull Time";
const ALIASES: Record<string, keyof TeacherRow> = {
 firstname:"firstName",givenname:"firstName",first:"firstName",middlename:"middleName",othername:"middleName",
 lastname:"lastName",surname:"lastName",familyname:"lastName",email:"email",emailaddress:"email",
 phone:"phone",mobile:"phone",phonenumber:"phone",qualification:"qualification",highestqualification:"qualification",
 designation:"designation",position:"designation",gender:"gender",sex:"gender",dob:"dateOfBirth",dateofbirth:"dateOfBirth",
 address:"address",maritalstatus:"maritalStatus",state:"stateOfOrigin",stateoforigin:"stateOfOrigin",lga:"lga",
 nationality:"nationality",class:"classIds",classname:"classIds",classes:"classIds",employmentdate:"employmentDate",
 employmenttype:"employmentType",emergencyname:"emergencyName",emergencycontactname:"emergencyName",
 emergencyphone:"emergencyPhone",emergencycontact:"emergencyPhone",bloodgroup:"bloodGroup",genotype:"genotype",nin:"nin",status:"status"
};
const keyOf = (value:string) => value.toLowerCase().trim().replace(/[^a-z0-9]/g,"");
function parseMatrix(source:string) {
 const first=source.split(/\r?\n/,1)[0]??""; const delimiter=first.includes("\t")?"\t":first.includes(";")&&!first.includes(",")?";":",";
 const rows:string[][]=[]; let row:string[]=[]; let field=""; let quoted=false;
 for(let i=0;i<source.length;i++){const c=source[i];if(quoted){if(c==='"'&&source[i+1]==='"'){field+='"';i++;}else if(c==='"')quoted=false;else field+=c;}else if(c==='"')quoted=true;else if(c===delimiter){row.push(field.trim());field="";}else if(c==="\n"||c==="\r"){if(c==="\r"&&source[i+1]==="\n")i++;row.push(field.trim());field="";if(row.some(Boolean))rows.push(row);row=[];}else field+=c;}
 row.push(field.trim());if(row.some(Boolean))rows.push(row);if(quoted)throw new Error("Unclosed quoted field in pasted data.");return rows;
}
function normalizeDate(value:string){const v=value.trim();if(!v)return "";let m=v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);let parts=m?[+m[1],+m[2],+m[3]]:null;if(!parts){m=v.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);if(m)parts=[+m[3],+m[2],+m[1]];}if(!parts)return "";const [y,mo,d]=parts;const dt=new Date(Date.UTC(y,mo-1,d));return dt.getUTCFullYear()===y&&dt.getUTCMonth()===mo-1&&dt.getUTCDate()===d?`${y}-${String(mo).padStart(2,"0")}-${String(d).padStart(2,"0")}`:"";}
function parseTeachers(source:string,classes:SchoolClass[]):ReviewRow[]{
 const matrix=parseMatrix(source);if(matrix.length<2)throw new Error("Paste a header row and at least one teacher.");
 const h=matrix.slice(0,10).findIndex(c=>{const keys=c.map(keyOf);return keys.some(k=>["firstname","givenname","first"].includes(k))&&keys.some(k=>["lastname","surname","familyname"].includes(k));});
 if(h<0)throw new Error("Could not detect headers. Include First Name and Last Name.");
 const headers=matrix[h].map(v=>ALIASES[keyOf(v)]);const classMap=new Map<string,SchoolClass[]>();classes.forEach(c=>{const k=keyOf(c.name);classMap.set(k,[...(classMap.get(k)||[]),c]);});
 const emails=new Set<string>();
 return matrix.slice(h+1).filter(r=>r.some(Boolean)).map((cells,index)=>{
  const raw:Record<string,string>={};headers.forEach((field,i)=>{if(field)raw[field]=cells[i]??"";});
  const t:TeacherRow={...EMPTY};(Object.keys(EMPTY) as (keyof TeacherRow)[]).forEach(k=>{if(k==="classIds"||k==="gender"||k==="status"||k==="employmentType")return;if(raw[k]!==undefined)(t as any)[k]=raw[k].trim();});
  const g=(raw.gender||"male").toLowerCase();t.gender=["female","f","woman"].includes(g)?"female":"male";
  const status=(raw.status||"active").toLowerCase();t.status=status==="inactive"?"inactive":"active";
  const emp=(raw.employmentType||"full_time").toLowerCase().replace(/[\s-]/g,"_");t.employmentType=(["part_time","contract","visiting"].includes(emp)?emp:"full_time") as TeacherRow["employmentType"];
  const rawDob=raw.dateOfBirth||"";t.dateOfBirth=normalizeDate(rawDob);const rawEmployment=raw.employmentDate||"";t.employmentDate=normalizeDate(rawEmployment);
  const rawClasses=raw.classIds||"";const names=rawClasses.split(/[;,|]/).map(x=>x.trim()).filter(Boolean);const issues:string[]=[];
  names.forEach(name=>{const found=classes.find(c=>c._id===name)||classMap.get(keyOf(name))?.[0];if(!found)issues.push(`Class “${name}” does not match a school class`);else if((classMap.get(keyOf(name))?.length||1)>1)issues.push(`Class “${name}” is ambiguous`);else if(!t.classIds.includes(found._id))t.classIds.push(found._id);});
  if(t.firstName.trim().length<2)issues.push("First name is required");if(t.lastName.trim().length<2)issues.push("Last name is required");
  if(t.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t.email))issues.push("Email address is invalid");
  if(t.email){const e=t.email.toLowerCase();if(emails.has(e))issues.push("Duplicate email in this import");emails.add(e);}
  if(!names.length)issues.push("Assign at least one class");
  if(rawDob&&!t.dateOfBirth)issues.push("Date of birth is invalid");if(rawEmployment&&!t.employmentDate)issues.push("Employment date is invalid");
  return {rowNumber:h+index+2,teacher:t,issues};
 });
}
export function TeacherBulkImportScreen(){
 const [classes,setClasses]=useState<SchoolClass[]>([]);const [paste,setPaste]=useState("");const [rows,setRows]=useState<ReviewRow[]>([]);
 const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);const [error,setError]=useState("");const [message,setMessage]=useState("");const [result,setResult]=useState<BulkResult|null>(null);
 const load=useCallback(async()=>{try{const token=await sessionStorage.getToken();if(!token)throw new Error("Please sign in again.");setClasses(await apiRequest<SchoolClass[]>("/classes",{token}));}catch(e){setError(e instanceof Error?e.message:"Unable to load classes.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 const ready=useMemo(()=>rows.filter(r=>!r.issues.length),[rows]);const created=useMemo(()=>result?.results?.filter(r=>r.action==="created"&&r.temporaryPassword)||[],[result]);
 const update=(index:number,patch:Partial<TeacherRow>)=>setRows(current=>{const next=current.map((r,i)=>i===index?{...r,teacher:{...r.teacher,...patch}}:r);const seen=new Set<string>();return next.map(r=>{const t=r.teacher;const issues:string[]=[];if(t.firstName.trim().length<2)issues.push("First name is required");if(t.lastName.trim().length<2)issues.push("Last name is required");if(t.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t.email))issues.push("Email address is invalid");if(t.email){const e=t.email.trim().toLowerCase();if(seen.has(e))issues.push("Duplicate email in this import");seen.add(e);}if(!t.classIds.length)issues.push("Assign at least one class");return {...r,issues};});});
 const analyze=()=>{setError("");setMessage("");setResult(null);try{const parsed=parseTeachers(paste,classes);setRows(parsed);setMessage(`Found ${parsed.length} teacher record(s). ${parsed.filter(r=>!r.issues.length).length} ready; ${parsed.filter(r=>r.issues.length).length} need attention.`);}catch(e){setRows([]);setError(e instanceof Error?e.message:"Unable to analyze teacher data.");}};
 const submit=async()=>{if(!ready.length){setError("Correct at least one teacher row before importing.");return;}setSaving(true);setError("");setResult(null);try{const token=await sessionStorage.getToken();if(!token)throw new Error("Please sign in again.");const payload=ready.map(({teacher:t})=>({...t,email:t.email.trim().toLowerCase(),dateOfBirth:t.dateOfBirth||null,employmentDate:t.employmentDate||null,isActive:t.status==="active"}));const data=await apiRequest<BulkResult>("/teachers/bulk",{method:"POST",token,body:{rows:payload}});setResult(data);setMessage(`Processed ${data.total??ready.length} rows · Created ${data.created??0} · Updated ${data.updated??0} · Failed ${data.failed??0}. New-account temporary passwords are shown once below.`);setRows([]);setPaste("");}catch(e){setError(e instanceof Error?e.message:"Teacher import failed.");}finally{setSaving(false);}};
 const credentialText=created.map(r=>[`Employee ID: ${r.employeeId||""}`,`Email: ${r.email||""}`,`Temporary password: ${r.temporaryPassword||""}`].join("\n")).join("\n\n---\n\n");
 const shareWhatsApp=async()=>{try{await Linking.openURL(`https://wa.me/?text=${encodeURIComponent("EduTrack teacher login credentials\n"+credentialText+"\nKeep private and change password after sign-in.")}`);}catch{setError("Unable to open WhatsApp.");}};
 const sharePdf=async()=>{try{const esc=(s:string)=>s.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]||c));const html=`<html><body style="font-family:Arial;padding:24px"><h2>EduTrack teacher login slips</h2>${created.map(r=>`<section style="border:1px solid #ccc;padding:18px;margin:12px 0"><b>Employee ID:</b> ${esc(r.employeeId||"")}<p><b>Email:</b> ${esc(r.email||"")}</p><p><b>Temporary password:</b> ${esc(r.temporaryPassword||"")}</p></section>`).join("")}<p>Keep credentials private. Change password after first sign-in.</p></body></html>`;const file=await Print.printToFileAsync({html});if(!await Sharing.isAvailableAsync())throw new Error("Sharing is unavailable on this device.");await Sharing.shareAsync(file.uri,{mimeType:"application/pdf",dialogTitle:"Teacher login slips"});}catch(e){setError(e instanceof Error?e.message:"Unable to create login slips.");}};
 return <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
  <Text style={styles.brand}>EduTrack</Text><Text style={styles.title}>Smart teacher bulk import</Text><Text style={styles.subtitle}>Paste copied Excel rows or CSV. Match teachers to school classes, validate each record and review before creating accounts.</Text>
  {!!error&&<Text style={styles.error}>{error}</Text>}{!!message&&<Text style={styles.success}>{message}</Text>}
  {loading?<ActivityIndicator color="#0B6E99" style={{marginTop:28}}/>:<>
   <View style={styles.help}><Text style={styles.helpTitle}>Recognized fields</Text><Text style={styles.helpText}>First / Given Name, Middle Name, Last Name / Surname, Email, Phone, Qualification, Designation, Gender, DOB, Class / Classes, Address, Marital Status, State of Origin, LGA, Nationality, Employment Date / Type, Emergency Contact, Blood Group, Genotype, NIN, Status.</Text><Text style={styles.helpText}>Required: first name, last name and at least one valid class. Existing teachers are matched by email within this school; their passwords are not changed.</Text></View>
   <View style={styles.actions}><Pressable onPress={()=>{setPaste(SAMPLE);setRows([]);setResult(null);}}><Text style={styles.link}>Load sample</Text></Pressable><Pressable onPress={()=>{setPaste("");setRows([]);setResult(null);setMessage("");setError("");}}><Text style={styles.muted}>Clear</Text></Pressable></View>
   <Text style={styles.label}>Paste teacher spreadsheet</Text><TextInput value={paste} onChangeText={v=>{setPaste(v);setRows([]);setResult(null);}} multiline autoCapitalize="none" style={styles.textarea} placeholder={SAMPLE}/>
   <Pressable disabled={!paste.trim()} onPress={analyze} style={styles.analyze}><Text style={styles.analyzeText}>Analyze & preview teachers</Text></Pressable>
   {!!rows.length&&<><Text style={styles.section}>Review {rows.length} teachers</Text><View style={styles.stats}><View style={styles.stat}><Text style={styles.statNumber}>{ready.length}</Text><Text style={styles.meta}>Ready</Text></View><View style={styles.stat}><Text style={[styles.statNumber,{color:"#B45309"}]}>{rows.length-ready.length}</Text><Text style={styles.meta}>Needs attention</Text></View></View>
    {rows.map((r,i)=><View key={r.rowNumber} style={styles.row}><Text style={styles.rowTitle}>Row {r.rowNumber} · {r.teacher.firstName} {r.teacher.lastName}</Text>
     <View style={styles.pair}><TextInput value={r.teacher.firstName} onChangeText={v=>update(i,{firstName:v})} style={[styles.field,styles.half]} placeholder="First name"/><TextInput value={r.teacher.lastName} onChangeText={v=>update(i,{lastName:v})} style={[styles.field,styles.half]} placeholder="Last name"/></View>
     <TextInput value={r.teacher.email} onChangeText={v=>update(i,{email:v})} style={styles.field} placeholder="Email (optional)" autoCapitalize="none" keyboardType="email-address"/>
     <TextInput value={r.teacher.phone} onChangeText={v=>update(i,{phone:v})} style={styles.field} placeholder="Phone (optional)" keyboardType="phone-pad"/>
     <Text style={styles.label}>Assigned classes</Text><View style={styles.chips}>{classes.map(c=><Pressable key={c._id} onPress={()=>update(i,{classIds:r.teacher.classIds.includes(c._id)?r.teacher.classIds.filter(id=>id!==c._id):[...r.teacher.classIds,c._id]})}><Text style={[styles.chip,r.teacher.classIds.includes(c._id)&&styles.activeChip]}>{c.name}</Text></Pressable>)}</View>
     <View style={styles.pair}><Pressable onPress={()=>update(i,{gender:r.teacher.gender==="male"?"female":"male"})} style={[styles.field,styles.half]}><Text style={styles.fieldText}>Gender: {r.teacher.gender}</Text></Pressable><TextInput value={r.teacher.designation} onChangeText={v=>update(i,{designation:v})} style={[styles.field,styles.half]} placeholder="Designation"/></View>
     {r.issues.map(issue=><Text key={issue} style={styles.issue}>• {issue}</Text>)}
    </View>)}
    <Pressable disabled={saving||!ready.length} onPress={()=>void submit()} style={[styles.submit,(saving||!ready.length)&&styles.disabled]}>{saving?<ActivityIndicator color="#fff"/>:<Text style={styles.submitText}>Import {ready.length} ready teachers</Text>}</Pressable>
   </>}
   {!!created.length&&<View style={styles.credentials}><Text style={styles.credentialTitle}>New teacher credentials · shown once</Text>{created.map(r=><View key={r.row}><Text style={styles.credential}>Employee ID: {r.employeeId}</Text><Text style={styles.credential}>Email: {r.email||"Not supplied"}</Text><Text style={styles.credential}>Temporary password: {r.temporaryPassword}</Text><View style={styles.divider}/></View>)}<Text style={styles.credentialNote}>Deliver these credentials securely. Do not share them in public groups.</Text><View style={styles.actions}><Pressable onPress={()=>void shareWhatsApp()}><Text style={styles.link}>Share via WhatsApp</Text></Pressable><Pressable onPress={()=>void sharePdf()}><Text style={styles.link}>Print / share PDF</Text></Pressable></View></View>}
  </>}
 </ScrollView>;
}
const styles=StyleSheet.create({screen:{flex:1,backgroundColor:"#F3F7FB"},content:{padding:20,paddingTop:54,paddingBottom:48},brand:{color:"#0B6E99",fontSize:17,fontWeight:"900"},title:{color:"#142B3A",fontSize:26,fontWeight:"900",marginTop:20},subtitle:{color:"#64748B",fontSize:13,lineHeight:20,marginTop:6},help:{backgroundColor:"#E8F4F8",borderRadius:11,padding:13,marginTop:18},helpTitle:{color:"#075985",fontSize:12,fontWeight:"900"},helpText:{color:"#376477",fontSize:10,lineHeight:16,marginTop:5},actions:{flexDirection:"row",justifyContent:"space-between",marginTop:12,marginBottom:6},link:{color:"#0B6E99",fontSize:12,fontWeight:"900"},muted:{color:"#64748B",fontSize:12,fontWeight:"800"},label:{color:"#334155",fontSize:11,fontWeight:"800",marginTop:12,marginBottom:6},textarea:{backgroundColor:"#fff",borderWidth:1,borderColor:"#CBD5E1",borderRadius:10,minHeight:160,padding:12,color:"#1E293B",fontSize:12,textAlignVertical:"top"},analyze:{backgroundColor:"#DFF2FA",borderRadius:10,padding:14,alignItems:"center",marginTop:10},analyzeText:{color:"#075985",fontWeight:"900"},section:{color:"#1E293B",fontSize:16,fontWeight:"900",marginTop:20},stats:{flexDirection:"row",gap:9,marginTop:8},stat:{flex:1,backgroundColor:"#fff",borderRadius:10,padding:12},statNumber:{color:"#047857",fontSize:22,fontWeight:"900"},meta:{color:"#64748B",fontSize:10},row:{backgroundColor:"#fff",borderWidth:1,borderColor:"#E2EAF0",borderRadius:12,padding:12,marginTop:10},rowTitle:{color:"#1E293B",fontSize:12,fontWeight:"900",marginBottom:6},pair:{flexDirection:"row",gap:7},field:{backgroundColor:"#F8FAFC",borderWidth:1,borderColor:"#D9E2EC",borderRadius:8,padding:10,color:"#1E293B",fontSize:11,marginTop:6},half:{flex:1},fieldText:{color:"#334155",fontSize:11},chips:{flexDirection:"row",flexWrap:"wrap",gap:6},chip:{color:"#475569",backgroundColor:"#F8FAFC",borderColor:"#D7E2EA",borderWidth:1,borderRadius:8,paddingHorizontal:9,paddingVertical:7,fontSize:10,fontWeight:"700"},activeChip:{color:"#075985",backgroundColor:"#DFF2FA",borderColor:"#0B6E99"},issue:{color:"#B45309",fontSize:10,marginTop:5},submit:{backgroundColor:"#0B6E99",borderRadius:11,padding:16,alignItems:"center",marginTop:18},submitText:{color:"#fff",fontWeight:"900"},disabled:{opacity:.45},credentials:{backgroundColor:"#DCFCE7",borderRadius:12,padding:14,marginTop:18},credentialTitle:{color:"#14532D",fontWeight:"900",fontSize:13,marginBottom:10},credential:{color:"#14532D",fontSize:11,marginTop:5},credentialNote:{color:"#166534",fontSize:10,marginTop:10},divider:{height:1,backgroundColor:"#BBF7D0",marginTop:10},error:{color:"#B91C1C",backgroundColor:"#FEE2E2",borderRadius:9,padding:10,marginTop:14,fontSize:12},success:{color:"#166534",backgroundColor:"#DCFCE7",borderRadius:9,padding:10,marginTop:14,fontSize:12}});
