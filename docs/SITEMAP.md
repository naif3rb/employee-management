# خريطة الموقع

```mermaid
flowchart TD
  R["ميدان"] --> A["الدخول والتفعيل والاستعادة والتحقق"]
  R --> O["واجهة المالك"]
  R --> E["واجهة العامل"]
  O --> C["الجهات والمشاريع والطلبات والمالية"]
  O --> D["المهام والمواعيد والتركيب والصيانة"]
  O --> W["المستودعات والمنتجات والمخزون والعهد"]
  O --> P["العمال والفرق والمواقع والحضور والإجازات"]
  O --> S["الموافقات والتقارير والإشعارات والأداء والسجل والإعدادات"]
  E --> T["مهامي ومواعيدي وتركيباتي والمشكلات"]
  E --> I["عهدتي والصرف والإرجاع والتالف والمفقود"]
  E --> U["الحضور والإجازات وأدائي والحساب والإشعارات"]
```

| الجمهور | المسارات المخططة |
|---|---|
| الحساب | `/login`، `/activate`، `/forgot-password`، `/reset-password`، `/mfa`، `/offline` |
| المالك، تشغيل ومالية | `/owner/{customers,orders,projects,tasks,calendar,installations,maintenance,finance}` |
| المالك، مخزون | `/owner/{products,warehouses,inventory,stock-movements,stock-transfers,custodies,stock-requests,stock-returns,stock-counts,damaged-products}` |
| المالك، إدارة | `/owner/{employees,teams,tracking,attendance,leave-requests,approvals,performance,reports,notifications,audit,settings}` |
| العامل | `/employee/{tasks,schedule,installations,issues,custody,stock-requests,stock-returns,damaged-products,attendance,leave-requests,performance,notifications,profile,settings}` |

المسارات الواردة تصور التنفيذ اللاحق. يعرض البحث نتائج مصرحًا بها، وتستخدم التفاصيل معرفًا ثابتًا. يظهر توقيت الرياض وأسماء الجهة والمشروع في تفاصيل المهمة عند الحاجة.
