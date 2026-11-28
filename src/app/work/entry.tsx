import Link from "next/link";
import {workClient} from "@/features/shared-work/supabase";
import {saveEntry} from "./entry-actions";
import {Items} from "./items";

function Field({label,name,type="text",optional=false,min}:{label:string,name:string,type?:string,optional?:boolean,min?:number}){
  return <label>{label}<input name={name} type={type} required={!optional} min={min} step={type==="number" && min===0 ? "0.01":undefined}/></label>;
}
const titles:Record<string,string>={customers:"إضافة جهة عميلة",projects:"إضافة مشروع",warehouses:"إضافة مستودع",products:"إضافة منتج",orders:"إنشاء طلب جديد"};
export async function Entry({section}:{section:string}){
  if(!Object.hasOwn(titles,section)) return null;
  const client=await workClient();
  if(!client) return null;
  const order=section==="orders";
  const customers=(order || section==="projects") ? (await client.from("customers").select("id,legal_name").order("legal_name")).data ?? [] : [];
  const products=order ? (await client.from("products").select("id,name").eq("active",true)).data ?? [] : [];
  const projects=order ? (await client.from("projects").select("id,name,customers(legal_name)")).data ?? [] : [];
  const workers=order ? (await client.from("members").select("id,name").eq("role","employee").eq("status","approved")).data ?? [] : [];
  const lines=order ? (await client.from("order_items").select("id,quantity,orders!inner(order_number,operations_status),products(name)").not("orders.operations_status","in","(closed,completed,cancelled)")).data ?? [] : [];
  function display(v:unknown,key:string){const obj=Array.isArray(v)?v[0]:v;return String(obj?.[key]??"");}
  const missingCustomer = (order || section==="projects") && !customers.length;
  const missingProduct = order && !products.length;
  return <><details className="panel entry-panel"><summary>{titles[section]}</summary>{missingCustomer || missingProduct ? <div className="entry-requisites"><p>أكمل البيانات التالية لتتمكن من الحفظ.</p>{missingCustomer && <Link href="/work?section=customers">إضافة الجهة العميلة</Link>}{missingProduct && <Link href="/work?section=products">إضافة المنتج المطلوب</Link>}</div> : <form className="account-form entry-form" action={saveEntry}>
    <input type="hidden" name="section" value={section}/><input type="hidden" name="request" value={crypto.randomUUID()}/>
    {!order && <><Field name="name" label="الاسم"/><Field name="code" label="الرمز الفريد"/></>}
    {section==="customers" && <label>نوع الجهة<select name="type"><option value="company">شركة</option><option value="institution">مؤسسة</option><option value="government">جهة حكومية</option></select></label>}
    {section==="warehouses" && <><Field label="المدينة" name="city" optional/><Field label="العنوان" name="address" optional/></>}
    {section==="products" && <><Field label="فئة المنتج" name="category"/><label>الوحدة<select name="unit"><option value="piece">قطعة</option><option value="box">صندوق</option><option value="set">طقم</option><option value="meter">متر</option></select></label><label><input type="checkbox" name="serial"/>تتبع الرقم التسلسلي</label></>}
    {(order || section==="projects") && <label>الجهة العميلة<select name="customer" required defaultValue=""><option value="">اختر الجهة</option>{customers.map(c=><option key={c.id} value={c.id}>{c.legal_name}</option>)}</select><Link href="/work?section=customers">إضافة جهة عميلة</Link></label>}
    {order && <><label>المشروع<select name="project"><option value="">بدون مشروع</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name} — {display(p.customers,"legal_name")}</option>)}</select></label>
    <Field name="doors" label="عدد الأبواب" type="number" min={1}/><Items products={products}/><Link href="/work?section=products">إضافة منتج</Link>
    <h3>الاتفاق المالي</h3><Field name="total" label="قيمة الاتفاق بالريال" type="number" min={0}/><Field name="deposit" label="الدفعة الأولى" type="number" min={0} optional/>
    <label>طريقة الدفعة<select name="method"><option>تحويل بنكي</option><option>نقدي</option><option>بطاقة</option></select></label>
    <h3>موعد التنفيذ وموقعه</h3><Field name="start" label="تاريخ البدء" type="date"/><Field name="due" label="الموعد النهائي" type="date"/>
    <Field name="address" label="عنوان الموقع" optional/><Field name="map" label="رابط خرائط Google" type="url" optional/><label>التعليمات<textarea name="notes"/></label></>}
    <button className="primary">حفظ</button></form>}</details>
    {order && lines.length>0 && <details className="panel entry-panel"><summary>إسناد بند طلب إلى عامل</summary><form className="account-form entry-form" action={saveEntry}>
    <input type="hidden" name="section" value="orders"/><input type="hidden" name="action" value="assign"/><input type="hidden" name="request" value={crypto.randomUUID()}/>
    <label>الطلب والبند<select required name="item">{lines.map(l=><option key={l.id} value={l.id}>{display(l.orders,"order_number")} — {display(l.products,"name")} ({l.quantity})</option>)}</select></label>
    <label>العامل<select required name="worker">{workers.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
    <Field name="qty" label="الكمية المسندة" min={1} type="number"/><Field name="title" label="عنوان المهمة"/><button className="primary">إسناد المهمة</button></form></details>}</>;
}

