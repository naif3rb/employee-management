import {workClient} from "@/features/shared-work/supabase";
import {collectPayment} from "./entry-actions";

export async function Finance(){
  const client = await workClient();
  if (!client) return <p>تعذّر الاتصال.</p>;
  const [balances,orders,payments] = await Promise.all([
    client.from("order_balances").select("order_id,total,paid,balance"),
    client.from("orders").select("id,order_number"),
    client.from("order_payments").select("id,order_id,paid_on,amount,method,reference").order("paid_on",{ascending:false}),
  ]);
  if (balances.error || orders.error || payments.error) return <p role="alert">تعذّر تحميل المالية.</p>;
  const refs = new Map(orders.data.map(order=>[order.id,order.order_number]));
  const money = new Intl.NumberFormat("ar-SA",{style:"currency",currency:"SAR"});
  return <><h1>المالية والتحصيل</h1>{balances.data.length===0 && <p>تظهر الاتفاقات هنا بعد إنشاء الطلب.</p>}
    {balances.data.map(row=><section className="panel employee-card" key={row.order_id}>
      <h2>طلب {refs.get(row.order_id)}</h2><p>الاتفاق {money.format(row.total)} · المحصّل {money.format(row.paid)} · المتبقي {money.format(row.balance)}</p>
      {row.balance>0 && <details className="entry-panel"><summary>تسجيل دفعة</summary><form className="entry-form account-form" action={collectPayment}>
        <input type="hidden" name="order" value={row.order_id}/><input type="hidden" name="command" value={crypto.randomUUID()}/>
        <label>المبلغ<input required type="number" name="amount" min="0.01" step="0.01" max={row.balance}/></label>
        <label>تاريخ التحصيل<input required name="date" type="date"/></label><label>طريقة الدفع<select name="method"><option>تحويل بنكي</option><option>نقدي</option><option>بطاقة</option></select></label>
        <label>رقم المرجع (اختياري)<input name="reference"/></label><label>ملاحظات<textarea name="notes"/></label><button className="primary">حفظ الدفعة</button>
      </form></details>}
      <h3>سجل الدفعات</h3>{payments.data.filter(p=>p.order_id===row.order_id).map(p=><p key={p.id}>{p.paid_on} · {money.format(p.amount)} · {p.method} {p.reference}</p>)}
    </section>)}</>;
}
