"use client";
import { useEffect,useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
export default function MfaSetup(){
 const router=useRouter(),[factorId,setFactorId]=useState(""),[qr,setQr]=useState(""),[secret,setSecret]=useState(""),[code,setCode]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[mode,setMode]=useState<"enroll"|"verify">("enroll");
 useEffect(()=>{
  let alive=true;
  async function prepare(){
   const supabase=createClient();
   const {data,error:listError}=await supabase.auth.mfa.listFactors();
   if(listError)throw listError;
   const verified=data.totp.find(f=>f.status==="verified");
   if(verified){if(alive){setFactorId(verified.id);setMode("verify");setLoading(false)}return}
   const pending=data.totp.find(f=>f.status!=="verified");
   if(pending){const {error:removeError}=await supabase.auth.mfa.unenroll({factorId:pending.id});if(removeError)throw removeError}
   const {data:enrollment,error:enrollError}=await supabase.auth.mfa.enroll({factorType:"totp",friendlyName:"YP Barber - Administrador"});
   if(enrollError)throw enrollError;
   if(alive){setFactorId(enrollment.id);setQr(enrollment.totp.qr_code);setSecret(enrollment.totp.secret);setMode("enroll");setLoading(false)}
  }
  prepare().catch(e=>{if(alive){setError(e instanceof Error?e.message:"Não foi possível preparar a verificação.");setLoading(false)}});
  return()=>{alive=false};
 },[]);
 async function verify(){
  setBusy(true);setError("");
  try{
   const supabase=createClient(),{data:challenge,error:challengeError}=await supabase.auth.mfa.challenge({factorId});
   if(challengeError)throw challengeError;
   const {error:verifyError}=await supabase.auth.mfa.verify({factorId,challengeId:challenge.id,code:code.trim()});
   if(verifyError)throw verifyError;
   router.replace("/admin");router.refresh();
  }catch(e){setError(e instanceof Error?e.message:"Código inválido. Tente novamente.");}
  finally{setBusy(false)}
 }
 return <div className="panel stack">
  {loading?<p>Preparando o autenticador...</p>:<>
   {mode==="enroll"?<><h2>1. Escaneie o QR Code</h2>{qr&&<Image src={qr} alt="QR Code de configuração do autenticador" width={220} height={220} unoptimized/>}<p className="muted">Se não conseguir escanear, insira este segredo manualmente no aplicativo autenticador:</p><p style={{overflowWrap:"anywhere"}}><strong>{secret}</strong></p></>:<><h2>Confirme seu autenticador</h2><p className="muted">Digite o código atual de seis dígitos do seu aplicativo autenticador.</p></>}
   <label>Código de verificação<input value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000"/></label>
   {error&&<p className="notice">{error}</p>}
   <button className="btn" type="button" disabled={busy||code.length!==6||!factorId} onClick={verify}>{busy?"VALIDANDO...":mode==="enroll"?"ATIVAR VERIFICAÇÃO EM DUAS ETAPAS":"CONFIRMAR CÓDIGO E ENTRAR"}</button>
   <p className="muted">Não compartilhe o QR Code nem o segredo com ninguém. Guarde uma cópia segura do segredo para recuperação.</p>
  </>}
 </div>;
}
