import { getDb } from "@/features/shared-work/db";
import { collectPayment } from "./entry-actions";

export async function Finance(){
  const balances=getDb().prepare(`SELECT a.order_id,a.total_cents,COALESCE(SUM(p.amount_cents),0) AS paid_cents,
    a.total_cents-COALESCE(SUM(p.amount_cents),0) AS balance_cents,o.order_number
    FROM order_agreements a JOIN orders o ON o.id=a.order_id
    LEFT JOIN order_payments p ON p.order_id=a.order_id GROUP BY a.order_id,a.total_cents,o.order_number
    ORDER BY o.created_at DESC`).all() as {order_id:string;total_cents:number;paid_cents:number;balance_cents:number;order_number:string}[];
  const payments=getDb().prepare("SELECT id,order_id,paid_on,amount_cents,method,reference FROM order_payments ORDER BY paid_on DESC,id DESC").all() as {id:string;order_id:string;paid_on:string;amount_cents:number;method:string;reference:string|null}[];
  const money=(amount:number)=>new Intl.NumberFormat("ar-SA",{style:"currency",currency:"SAR"}).format(amount/100);
  return <><h1>المالية والتحصيل</h1>{balances.length===0&&<p>تظهر الاتفاقات هنا بعد إنشاء الطلب.</p>}
  {balances.map(row=><section className="panel employee-card" key={row.order_id}><h2>طلب {row.order_number}</h2>
    <p>الاتفاق {money(row.total_cents)} · المحصّل {money(row.paid_cents)} · المتبقي {money(row.balance_cents)}</p>
    {row.balance_cents>0&&<details className="entry-panel"><summary>تسجيل دفعة</summary><form className="entry-form account-form" action={collectPayment}>
      <input type="hidden" name="order" value={row.order_id}/><input type="hidden" name="command" value={crypto.randomUUID()}/>
      <label>المبلغ<input required type="number" name="amount" min="0.01" step="0.01" max={row.balance_cents/100}/></label>
      <label>تاريخ التحصيل<input required name="date" type="date"/></label><label>طريقة الدفع<select name="method"><option>تحويل بنكي</option><option>نقدي</option><option>بطاقة</option></select></label>
      <label>رقم المرجع (اختياري)<input name="reference"/></label><label>ملاحظات<textarea name="notes"/></label><button className="primary">حفظ الدفعة</button>
    </form></details>}
    <h3>سجل الدفعات</h3>{payments.filter(p=>p.order_id===row.order_id).map(p=><p key={p.id}>{p.paid_on} · {money(p.amount_cents)} · {p.method} {p.reference}</p>)}
  </section>)}</>;
}
