import { useCallback,useEffect,useState } from "react";
import { ActivityIndicator,Alert,Pressable,ScrollView,StyleSheet,Text,TextInput,View } from "react-native";
import { useLocalSearchParams,useRouter } from "expo-router";
import { apiRequest } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { sessionStorage } from "@/services/session";

type SchoolClass={_id:string;name:string};
type ParentItem={_id:string;userId?:{firstName?:string;lastName?:string;email?:string}};
type ParentRef=string|{_id:string};
type StudentProfile={
 _id:string;firstName:string;middleName?:string;lastName:string;admissionNumber:string;gender?:"male"|"female";
 classId?:string|{_id:string};parentIds?:ParentRef[];status?:"active"|"inactive"|"suspended"|"graduated";
 dateOfBirth?:string|null;entryType?:"new"|"transfer"|"promotion"|"reentry";previousSchool?:string;stateOfOrigin?:string;lga?:string;
 email?:string;phone?:string;address?:string;emergencyName?:string;emergencyPhone?:string;bloodGroup?:string;genotype?:string;nin?:string;birthCertificateNo?:string;
};
type FormState={
 firstName:string;middleName:string;lastName:string;admissionNumber:string;gender:"male"|"female";classId:string;
 parentIds:string[];status:"active"|"inactive"|"suspended"|"graduated";dateOfBirth:string;entryType:"new"|"transfer"|"promotion"|"reentry";
 previousSchool:string;stateOfOrigin:string;lga:string;email:string;phone:string;address:string;emergencyName:string;emergencyPhone:string;
 bloodGroup:string;genotype:string;nin:string;birthCertificateNo:string;
};
const empty:FormState={firstName:"",middleName:"",lastName:"",admissionNumber:"",gender:"male",classId:"",parentIds:[],status:"active",dateOfBirth:"",entryType:"new",previousSchool:"",stateOfOrigin:"",lga:"",email:"",phone:"",address:"",emergencyName:"",emergencyPhone:"",bloodGroup:"",genotype:"",nin:"",birthCertificateNo:""};
const textFields:(keyof FormState)[]=["firstName","middleName","lastName","admissionNumber","dateOfBirth","previousSchool","stateOfOrigin","lga","email","phone","address","emergencyName","emergencyPhone","nin","birthCertificateNo"];
const labels:Record<string,string>={firstName:"First name *",middleName:"Middle name",lastName:"Last name *",admissionNumber:"Admission number *",dateOfBirth:"Date of birth (YYYY-MM-DD)",previousSchool:"Previous school",stateOfOrigin:"State of origin",lga:"Local government area",email:"Email",phone:"Phone",address:"Home address",emergencyName:"Emergency contact name",emergencyPhone:"Emergency contact phone",nin:"NIN",birthCertificateNo:"Birth certificate number"};
function idOf(value:ParentRef){return typeof value==="string"?value:value?._id||"";}
export function StudentEditScreen(){
 const {id}=useLocalSearchParams<{id:string}>();const router=useRouter();const {user}=useAuth();
 const [classes,setClasses]=useState<SchoolClass[]>([]);const [parents,setParents]=useState<ParentItem[]>([]);const [profile,setProfile]=useState<StudentProfile|null>(null);
 const [form,setForm]=useState<FormState>(empty);const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);const [error,setError]=useState("");const [message,setMessage]=useState("");
 const load=useCallback(async()=>{
  if(!user?.id||!id)return;setLoading(true);setError("");
  try{
   const token=await sessionStorage.getToken();if(!token)throw new Error("Please sign in again.");
   const [student,classRows,parentRows]=await Promise.all([
    apiRequest<StudentProfile>(`/students/${encodeURIComponent(id)}`,{token}),
    apiRequest<SchoolClass[]>("/classes",{token}),apiRequest<ParentItem[]>("/parents",{token}),
   ]);
   setProfile(student);setClasses(classRows);setParents(parentRows);
   setForm({
    ...empty,firstName:student.firstName||"",middleName:student.middleName||"",lastName:student.lastName||"",admissionNumber:student.admissionNumber||"",
    gender:student.gender||"male",classId:typeof student.classId==="string"?student.classId:student.classId?._id||"",
    parentIds:(student.parentIds||[]).map(idOf).filter(Boolean),status:student.status||"active",
    dateOfBirth:student.dateOfBirth?new Date(student.dateOfBirth).toISOString().slice(0,10):"",
    entryType:student.entryType||"new",previousSchool:student.previousSchool||"",stateOfOrigin:student.stateOfOrigin||"",lga:student.lga||"",
    email:student.email||"",phone:student.phone||"",address:student.address||"",emergencyName:student.emergencyName||"",emergencyPhone:student.emergencyPhone||"",
    bloodGroup:student.bloodGroup||"",genotype:student.genotype||"",nin:student.nin||"",birthCertificateNo:student.birthCertificateNo||"",
   });
  }catch(cause){setError(cause instanceof Error?cause.message:"Unable to load student profile.");}
  finally{setLoading(false);}
 },[user?.id,id]);
 useEffect(()=>{void load();},[load]);
 const update=<K extends keyof FormState>(key:K,value:FormState[K])=>setForm(current=>({...current,[key]:value}));
 const toggleParent=(parentId:string)=>setForm(current=>({...current,parentIds:current.parentIds.includes(parentId)?current.parentIds.filter(x=>x!==parentId):[...current.parentIds,parentId]}));
 const save=async()=>{
  if(form.firstName.trim().length<2||form.lastName.trim().length<2||form.admissionNumber.trim().length<2||!form.classId){setError("First name, last name, admission number and class are required.");return;}
  if(form.email.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())){setError("Enter a valid email address.");return;}
  setSaving(true);setError("");setMessage("");
  try{
   const token=await sessionStorage.getToken();if(!token)throw new Error("Please sign in again.");
   await apiRequest(`/students/${encodeURIComponent(id)}`,{method:"PUT",token,body:{...form,firstName:form.firstName.trim(),middleName:form.middleName.trim(),lastName:form.lastName.trim(),admissionNumber:form.admissionNumber.trim(),email:form.email.trim(),dateOfBirth:form.dateOfBirth||null,bloodGroup:form.bloodGroup||undefined,genotype:form.genotype||undefined}});
   setMessage("Student record updated successfully.");await load();
  }catch(cause){setError(cause instanceof Error?cause.message:"Unable to update student.");}
  finally{setSaving(false);}
 };
 const deleteRecord=()=>Alert.alert("Delete student?","This permanently removes the student record and may affect related school records.",[
  {text:"Cancel",style:"cancel"},{text:"Delete",style:"destructive",onPress:()=>{void(async()=>{
   try{const token=await sessionStorage.getToken();if(!token)throw new Error("Please sign in again.");await apiRequest(`/students/${encodeURIComponent(id)}`,{method:"DELETE",token});router.back();}
   catch(cause){setError(cause instanceof Error?cause.message:"Unable to delete student.");}
  })();}},
 ]);
 const choices=(key:"gender"|"entryType"|"status"|"bloodGroup"|"genotype",values:string[])=> <View><Text style={styles.label}>{key==="status"?"Student status":key==="entryType"?"Entry type":key==="gender"?"Gender":key==="bloodGroup"?"Blood group":"Genotype"}</Text><View style={styles.choices}>{values.map(value=><Pressable key={value} onPress={()=>update(key,value as never)}><Text style={[styles.choice,form[key]===value&&styles.choiceActive]}>{value?value[0].toUpperCase()+value.slice(1):"Not specified"}</Text></Pressable>)}</View></View>;
 if(loading)return <View style={styles.center}><ActivityIndicator color="#0B6E99" size="large"/></View>;
 return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
  <Text style={styles.brand}>EduTrack</Text><Text style={styles.title}>Edit student</Text><Text style={styles.subtitle}>{profile?.admissionNumber||"Student profile"} · Full student record</Text>
  {!!error&&<Text style={styles.error}>{error}</Text>}{!!message&&<Text style={styles.success}>{message}</Text>}
  <View style={styles.card}><Text style={styles.sectionTitle}>Personal information</Text>
   {textFields.slice(0,5).map(key=><View key={key}><Text style={styles.label}>{labels[key]}</Text><TextInput value={form[key] as string} onChangeText={value=>update(key,value as never)} style={styles.input} autoCapitalize={key==="email"?"none":key==="admissionNumber"?"characters":"words"} keyboardType={key==="dateOfBirth"?"numbers-and-punctuation":key==="email"?"email-address":"default"}/></View>)}
   {choices("gender",["male","female"])}
  </View>
  <View style={styles.card}><Text style={styles.sectionTitle}>Academic information</Text><Text style={styles.label}>Class</Text><View style={styles.choices}>{classes.map(item=><Pressable key={item._id} onPress={()=>update("classId",item._id)}><Text style={[styles.choice,form.classId===item._id&&styles.choiceActive]}>{item.name}</Text></Pressable>)}</View>
   {choices("entryType",["new","transfer","promotion","reentry"])}
   {textFields.slice(5,8).map(key=><View key={key}><Text style={styles.label}>{labels[key]}</Text><TextInput value={form[key] as string} onChangeText={value=>update(key,value as never)} style={styles.input}/></View>)}
   {choices("status",["active","inactive","suspended","graduated"])}
  </View>
  <View style={styles.card}><Text style={styles.sectionTitle}>Parents / guardians</Text><Text style={styles.helper}>Select all parent accounts linked to this student.</Text><View style={styles.choices}>{parents.map(parent=>{const name=[parent.userId?.firstName,parent.userId?.lastName].filter(Boolean).join(" ")||parent.userId?.email||"Parent";return <Pressable key={parent._id} onPress={()=>toggleParent(parent._id)}><Text style={[styles.choice,form.parentIds.includes(parent._id)&&styles.choiceActive]}>{name}</Text></Pressable>;})}</View>{!parents.length&&<Text style={styles.helper}>No parent accounts registered.</Text>}</View>
  <View style={styles.card}><Text style={styles.sectionTitle}>Contact and emergency details</Text>
   {textFields.slice(8,13).map(key=><View key={key}><Text style={styles.label}>{labels[key]}</Text><TextInput value={form[key] as string} onChangeText={value=>update(key,value as never)} style={styles.input} keyboardType={key==="email"?"email-address":key==="phone"||key==="emergencyPhone"?"phone-pad":"default"}/></View>)}
  </View>
  <View style={styles.card}><Text style={styles.sectionTitle}>Health and identity documents</Text>{choices("bloodGroup",["","A+","A-","B+","B-","AB+","AB-","O+","O-"])}{choices("genotype",["","AA","AS","SS","AC","SC"])}
   {textFields.slice(13).map(key=><View key={key}><Text style={styles.label}>{labels[key]}</Text><TextInput value={form[key] as string} onChangeText={value=>update(key,value as never)} style={styles.input}/></View>)}
  </View>
  <Pressable disabled={saving} onPress={()=>void save()} style={[styles.primary,saving&&styles.disabled]}>{saving?<ActivityIndicator color="#fff"/>:<Text style={styles.primaryText}>Save changes</Text>}</Pressable>
  <Pressable onPress={deleteRecord} style={styles.delete}><Text style={styles.deleteText}>Delete student</Text></Pressable>
 </ScrollView>;
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:"#F3F7FB"},content:{padding:20,paddingTop:54,paddingBottom:48},center:{flex:1,alignItems:"center",justifyContent:"center"},
 brand:{color:"#0B6E99",fontSize:17,fontWeight:"900"},title:{color:"#142B3A",fontSize:27,fontWeight:"900",marginTop:22},subtitle:{color:"#64748B",fontSize:13,marginTop:6},
 card:{backgroundColor:"#fff",borderWidth:1,borderColor:"#E2EAF0",borderRadius:13,padding:14,marginTop:15},sectionTitle:{color:"#1E293B",fontSize:15,fontWeight:"900"},
 label:{color:"#334155",fontSize:11,fontWeight:"800",marginTop:14,marginBottom:6},input:{backgroundColor:"#fff",borderWidth:1,borderColor:"#CBD5E1",borderRadius:9,padding:12,color:"#1E293B",fontSize:13},
 choices:{flexDirection:"row",flexWrap:"wrap",gap:7,marginTop:5},choice:{color:"#475569",backgroundColor:"#F1F5F9",borderWidth:1,borderColor:"#D7E2EA",borderRadius:8,paddingHorizontal:10,paddingVertical:8,fontSize:10,fontWeight:"800"},
 choiceActive:{color:"#075985",backgroundColor:"#DFF2FA",borderColor:"#0B6E99"},helper:{color:"#64748B",fontSize:11,marginTop:7},primary:{backgroundColor:"#0B6E99",borderRadius:11,padding:16,alignItems:"center",marginTop:20},
 primaryText:{color:"#fff",fontWeight:"900",fontSize:13},disabled:{opacity:.5},error:{color:"#B91C1C",backgroundColor:"#FEE2E2",padding:11,borderRadius:9,marginTop:14,fontSize:12},
 success:{color:"#166534",backgroundColor:"#DCFCE7",padding:11,borderRadius:9,marginTop:14,fontSize:12},delete:{borderWidth:1,borderColor:"#DC2626",borderRadius:10,padding:14,alignItems:"center",marginTop:12},deleteText:{color:"#B91C1C",fontWeight:"900",fontSize:12},
});
