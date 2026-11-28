"use client";
import {useState} from "react";

export function Items({products}:{products:{id:string,name:string}[]}) {
  const [count,setCount]=useState(1);
  return <fieldset><legend>بنود الطلب</legend>{Array.from({length:count},(_,i)=><div key={i}>
    <label>المنتج<select name="product" required defaultValue=""><option value="" disabled>اختر المنتج</option>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label>الكمية<input name="quantity" type="number" min="1" defaultValue="1" required/></label>
  </div>)}<button type="button" disabled={count>=100} onClick={()=>setCount(count+1)}>إضافة بند</button>
  {count>1 && <button type="button" onClick={()=>setCount(count-1)}>إزالة آخر بند</button>}</fieldset>;
}
