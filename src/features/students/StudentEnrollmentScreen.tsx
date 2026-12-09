import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type SchoolClass = { _id: string; name: string; level?: string };
type ParentItem = { _id: string; userId?: { firstName?: string; lastName?: string; email?: string } };
type CreatedStudent = { firstName?: string; middleName?: string; lastName?: string; admissionNumber?: string; loginCredentials?: { admissionNumber?: string; temporaryPassword?: string } | null };
type FormState = {
  firstName: string; middleName: string; lastName: string; admissionNumber: string; gender: "male" | "female";
  dateOfBirth: string; classId: string; entryType: "new" | "transfer" | "promotion" | "reentry";
  previousSchool: string; stateOfOrigin: string; lga: string; address: string; email: string; phone: string;
  emergencyName: string; emergencyPhone: string; bloodGroup: string; genotype: string; nin: string; birthCertificateNo: string;
};
const initialForm: FormState = {
  firstName:"",middleName:"",lastName:"",admissionNumber:"",gender:"male",dateOfBirth:"",classId:"",
  entryType:"new",previousSchool:"",stateOfOrigin:"",lga:"",address:"",email:"",phone:"",
  emergencyName:"",emergencyPhone:"",bloodGroup:"",genotype:"",nin:"",birthCertificateNo:"",
};
const fieldGroups: { title:string; fields:(keyof FormState)[] }[] = [
  {title:"Personal information",fields:["firstName","middleName","lastName","admissionNumber","dateOfBirth","gender"]},
  {title:"Academic information",fields:["classId","entryType","previousSchool"]},
  {title:"Location and contact",fields:["stateOfOrigin","lga","address","phone","email"]},
  {title:"Emergency contact",fields:["emergencyName","emergencyPhone"]},
  {title:"Health and documents",fields:["bloodGroup","genotype","nin","birthCertificateNo"]},
];
const labels: Record<keyof FormState,string> = {
  firstName:"First name *",middleName:"Middle name",lastName:"Last name *",admissionNumber:"Admission number *",gender:"Gender",
  dateOfBirth:"Date of birth (YYYY-MM-DD)",classId:"Class *",entryType:"Entry type",previousSchool:"Previous school",
  stateOfOrigin:"State of origin",lga:"Local government area",address:"Home address",email:"Email",phone:"Phone",
  emergencyName:"Emergency contact name",emergencyPhone:"Emergency contact phone",bloodGroup:"Blood group",genotype:"Genotype",
  nin:"NIN",birthCertificateNo:"Birth certificate number",
};
const choices: Partial<Record<keyof FormState,string[]>> = {
  gender:["male","female"],entryType:["new","transfer","promotion","reentry"],
  bloodGroup:["","A+","A-","B+","B-","AB+","AB-","O+","O-"],genotype:["","AA","AS","SS","AC","SC"],
};
export function StudentEnrollmentScreen() {
  const {user}=useAuth();
  const [classes,setClasses]=useState<SchoolClass[]>([]);
  const [parents,setParents]=useState<ParentItem[]>([]);
  const [selectedParents,setSelectedParents]=useState<string[]>([]);
  const [form,setForm]=useState<FormState>(initialForm);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [created,setCreated]=useState<CreatedStudent|null>(null);

  const loadOptions=useCallback(async()=>{
    if(!user?.id)return;
    setLoading(true);setError("");
    try{
      const token=await sessionStorage.getToken();if(!token)throw new Error("Please sign in again.");
      const [classRows,parentRows]=await Promise.all([
        apiRequest<SchoolClass[]>("/classes",{token}),apiRequest<ParentItem[]>("/parents",{token}),
      ]);
      setClasses(classRows);setParents(parentRows);
      setForm(current=>({...current,classId:current.classId||classRows[0]?._id||""}));
    }catch(cause){setError(cause instanceof Error?cause.message:"Unable to load school options.");}
    finally{setLoading(false);}
  },[user?.id]);
  useEffect(()=>{void loadOptions();},[loadOptions]);

  const update=<K extends keyof FormState>(key:K,value:FormState[K])=>setForm(current=>({...current,[key]:value}));
  const toggleParent=(id:string)=>setSelectedParents(current=>current.includes(id)?current.filter(x=>x!==id):[...current,id]);
  const submit=async()=>{
    setError("");setCreated(null);
    if(form.firstName.trim().length<2||form.lastName.trim().length<2||form.admissionNumber.trim().length<2||!form.classId){
      setError("First name, last name, admission number and class are required.");return;
    }
    if(form.email.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())){setError("Enter a valid email address.");return;}
    setSaving(true);
    try{
      const token=await sessionStorage.getToken();if(!token)throw new Error("Please sign in again.");
      const result=await apiRequest<CreatedStudent>("/students",{method:"POST",token,body:{
        ...form,firstName:form.firstName.trim(),middleName:form.middleName.trim(),lastName:form.lastName.trim(),
        admissionNumber:form.admissionNumber.trim(),email:form.email.trim(),dateOfBirth:form.dateOfBirth||undefined,
        bloodGroup:form.bloodGroup||undefined,genotype:form.genotype||undefined,parentIds:selectedParents,status:"active",
      }});
      setCreated(result);setForm({...initialForm,classId:classes[0]?._id||""});setSelectedParents([]);
      Alert.alert("Student enrolled","The student record has been created successfully.");
    }catch(cause){setError(cause instanceof Error?cause.message:"Unable to enroll student.");}
    finally{setSaving(false);}
  };
  const shareWhatsApp=async()=>{
    if(!created?.loginCredentials?.temporaryPassword)return;
    const message=["EduTrack Student Login",`Student: ${[created.firstName,created.middleName,created.lastName].filter(Boolean).join(" ")}`,
      `Admission number: ${created.loginCredentials.admissionNumber||created.admissionNumber||""}`,
      `Temporary password: ${created.loginCredentials.temporaryPassword}`,"Keep these credentials private and change the password after first sign-in."].join("\n");
    try{await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(message)}`);}catch{setError("Unable to open WhatsApp sharing.");}
  };
  const sharePdf=async()=>{
    if(!created?.loginCredentials?.temporaryPassword)return;
    const safe=(value:string)=>value.replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]??ch));
    const html=`<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial;padding:25px;color:#172b3a}.slip{border:1px solid #cbd5e1;border-radius:12px;padding:25px}.brand{color:#0b6e99;font-weight:bold}.line{border-bottom:1px solid #e2e8f0;padding:13px 0}.note{color:#9a3412;font-size:11px;margin-top:20px}</style></head><body><main class="slip"><div class="brand">EduTrack</div><h2>Student Login Slip</h2><p>${safe([created.firstName,created.middleName,created.lastName].filter(Boolean).join(" "))}</p><div class="line">Admission number: <strong>${safe(created.loginCredentials.admissionNumber||created.admissionNumber||"")}</strong></div><div class="line">Temporary password: <strong>${safe(created.loginCredentials.temporaryPassword)}</strong></div><p class="note">Keep this slip private. Change the password after first sign-in.</p></main></body></html>`;
    try{const file=await Print.printToFileAsync({html});if(!await Sharing.isAvailableAsync())throw new Error("Sharing is unavailable.");await Sharing.shareAsync(file.uri,{mimeType:"application/pdf",dialogTitle:"Share student login slip",UTI:"com.adobe.pdf"});}
    catch(cause){setError(cause instanceof Error?cause.message:"Unable to create login slip.");}
  };
  const renderField=(key:keyof FormState)=>{
    if(key==="classId")return <View key={key}><Text style={styles.label}>{labels[key]}</Text><View style={styles.choices}>{classes.map(item=><Pressable key={item._id} onPress={()=>update(key,item._id)}><Text style={[styles.choice,form.classId===item._id&&styles.choiceActive]}>{item.name}</Text></Pressable>)}</View></View>;
    if(choices[key])return <View key={key}><Text style={styles.label}>{labels[key]}</Text><View style={styles.choices}>{choices[key]!.map(value=><Pressable key={value||"none"} onPress={()=>update(key,value as never)}><Text style={[styles.choice,(form[key] as string)===value&&styles.choiceActive]}>{value?value[0].toUpperCase()+value.slice(1):"Not specified"}</Text></Pressable>)}</View></View>;
    return <View key={key}><Text style={styles.label}>{labels[key]}</Text><TextInput value={form[key] as string} onChangeText={value=>update(key,value as never)} style={styles.input} placeholder={labels[key].replace(" *","")} keyboardType={key==="phone"||key==="emergencyPhone"?"phone-pad":key==="email"?"email-address":"default"} autoCapitalize={key==="email"?"none":key==="admissionNumber"||key==="nin"?"characters":"words"}/></View>;
  };
  return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <Text style={styles.brand}>EduTrack</Text><Text style={styles.title}>Enroll student</Text>
    <Text style={styles.subtitle}>Complete the student profile using the same fields available on the web portal.</Text>
    {!!error&&<Text style={styles.error}>{error}</Text>}
    {created&&<View style={styles.successCard}><Text style={styles.successTitle}>Student enrolled successfully</Text>
      <Text style={styles.successText}>{[created.firstName,created.middleName,created.lastName].filter(Boolean).join(" ")} · {created.admissionNumber}</Text>
      {created.loginCredentials?.temporaryPassword?<><Text style={styles.credential}>Admission number: {created.loginCredentials.admissionNumber||created.admissionNumber}</Text>
        <Text style={styles.credential}>Temporary password: {created.loginCredentials.temporaryPassword}</Text>
        <View style={styles.choices}><Pressable onPress={()=>void shareWhatsApp()}><Text style={styles.choice}>Share WhatsApp</Text></Pressable><Pressable onPress={()=>void sharePdf()}><Text style={styles.choice}>Print / share PDF</Text></Pressable></View></>:<Text style={styles.successText}>Login account was not created or is managed by school settings.</Text>}
    </View>}
    {loading?<ActivityIndicator color="#0B6E99" style={{marginTop:20}}/>:fieldGroups.map(group=><View key={group.title} style={styles.card}><Text style={styles.sectionTitle}>{group.title}</Text>{group.fields.map(renderField)}</View>)}
    {!loading&&<View style={styles.card}><Text style={styles.sectionTitle}>Parents / guardians</Text><Text style={styles.helper}>Select one or more registered parent accounts.</Text><View style={styles.choices}>{parents.map(parent=>{const name=[parent.userId?.firstName,parent.userId?.lastName].filter(Boolean).join(" ")||parent.userId?.email||"Parent";return <Pressable key={parent._id} onPress={()=>toggleParent(parent._id)}><Text style={[styles.choice,selectedParents.includes(parent._id)&&styles.choiceActive]}>{name}</Text></Pressable>;})}</View>{!parents.length&&<Text style={styles.helper}>No parent accounts registered yet.</Text>}</View>}
    <Pressable disabled={saving||loading} onPress={()=>void submit()} style={[styles.submit,(saving||loading)&&styles.disabled]}>{saving?<ActivityIndicator color="#fff"/>:<Text style={styles.submitText}>Enroll student</Text>}</Pressable>
  </ScrollView>;
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:"#F3F7FB"},content:{padding:20,paddingTop:54,paddingBottom:48},brand:{color:"#0B6E99",fontSize:17,fontWeight:"900"},
 title:{color:"#142B3A",fontSize:27,fontWeight:"900",marginTop:22},subtitle:{color:"#64748B",fontSize:13,lineHeight:20,marginTop:6},
 card:{backgroundColor:"#fff",borderWidth:1,borderColor:"#E2EAF0",borderRadius:13,padding:14,marginTop:15},sectionTitle:{color:"#1E293B",fontSize:15,fontWeight:"900"},
 label:{color:"#334155",fontSize:11,fontWeight:"800",marginTop:14,marginBottom:6},input:{backgroundColor:"#fff",borderWidth:1,borderColor:"#CBD5E1",borderRadius:9,padding:12,color:"#1E293B",fontSize:13},
 choices:{flexDirection:"row",flexWrap:"wrap",gap:7,marginTop:5},choice:{color:"#475569",backgroundColor:"#F1F5F9",borderWidth:1,borderColor:"#D7E2EA",borderRadius:8,paddingHorizontal:10,paddingVertical:8,fontSize:10,fontWeight:"800"},
 choiceActive:{color:"#075985",backgroundColor:"#DFF2FA",borderColor:"#0B6E99"},helper:{color:"#64748B",fontSize:11,marginTop:7},submit:{backgroundColor:"#0B6E99",borderRadius:11,padding:16,alignItems:"center",marginTop:20},
 submitText:{color:"#fff",fontWeight:"900",fontSize:13},disabled:{opacity:.5},error:{color:"#B91C1C",backgroundColor:"#FEE2E2",padding:11,borderRadius:9,marginTop:14,fontSize:12},
 successCard:{backgroundColor:"#DCFCE7",borderRadius:12,padding:14,marginTop:16},successTitle:{color:"#166534",fontWeight:"900",fontSize:14},successText:{color:"#166534",fontSize:12,marginTop:7},credential:{color:"#14532D",fontSize:12,fontWeight:"900",marginTop:8},
});
