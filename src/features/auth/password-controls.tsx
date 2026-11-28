"use client";
import { useActionState, useState } from "react";
import { recoveryLink, resetPassword } from "@/app/work/actions";

export function RecoveryLink({id}:{id:string}) {
  const [message,action,busy] = useActionState(recoveryLink,"");
  return <form action={action}><input name="id" type="hidden" value={id}/><button disabled={busy}>إصدار رابط استعادة خاص</button>
    {message && <output dir="ltr">{message.startsWith("/") ? location.origin + message : message}</output>}</form>;
}
export function ResetForm() {
  const [error,action,busy] = useActionState(async (_:string,form:FormData) => {
    form.set("token",new URLSearchParams(location.hash.slice(1)).get("token") ?? "");
    form.set("code",new URLSearchParams(location.search).get("code") ?? "");
    return resetPassword(form);
  },"");
  return <form className="account-form" action={action}><label>كلمة المرور الجديدة<input required type="password" name="password" autoComplete="new-password" minLength={10}/></label>
    <label>تأكيد كلمة المرور<input required type="password" name="confirm" autoComplete="new-password"/></label><button disabled={busy}>حفظ كلمة المرور</button><p role="alert">{error}</p></form>;
}
export function LoginPassword() {
  const [visible,show] = useState(false);
  return <><label>كلمة المرور<input type={visible ? "text":"password"} name="password" autoComplete="current-password" required/></label>
    <button type="button" aria-pressed={visible} onClick={()=>show(!visible)}>{visible ? "إخفاء كلمة المرور":"إظهار كلمة المرور"}</button>
    <label><input type="checkbox" name="remember"/>تذكر تسجيل الدخول</label></>;
}
