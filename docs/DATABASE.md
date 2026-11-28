# تصميم قاعدة البيانات

| المجال | جداول أولية ومصدر الحقيقة |
|---|---|
| الهوية | `auth.users` للهوية و`profiles` للتفضيلات. `employees` سجل العمل. `roles`, `permissions`, `role_permissions`, `user_roles` للتفويض و`teams`, `team_members` للعضوية |
| العملاء | `customers`, `customer_addresses`, `projects`, `project_members`, `orders`, `order_items`، وسجل الحالات والملاحظات والمرفقات |
| التنفيذ | `tasks`, `task_assignments`, `appointments`, `task_status_history`, `installations`, `installation_items`, `installation_photos`, `customer_confirmations` |
| المخزون | `product_categories`, `products`, `product_serials`, `warehouses`, `stock_locations`, `stock_movements`, `stock_movement_items`, `stock_balances`, `stock_reservations`, `stock_requests`, `stock_request_items`, `stock_counts`, `stock_count_items` |
| المواقع والنظام | `employee_locations`, `location_sessions`, `notifications`, `notification_preferences`, `push_subscriptions`, `audit_logs`, `idempotency_records`, `outbox_events`, `system_settings` |

- دفتر الحركات مصدر الحقيقة التاريخي. الأرصدة لكل موقع ومنتج إسقاط محدث داخل نفس المعاملة، قابل لإعادة البناء والمطابقة. العهدة والتالف وتحويل فوري تعرض من المواقع والحركات. التحويل متعدد الخطوات يحتاج سجل طلب حالته مستقلة عن الترحيل. الطلبات التشغيلية تتضمن الموافقات الخاصة بها. جدول موافقات عام مؤجل إلى حين وجود أكثر من مجال يحتاج القواعد نفسها.
- تحفظ حالة الطلب والمهمة في سجلاتهما، ويكتب التاريخ مع الانتقال في معاملة واحدة. مواعيد التنفيذ مصدرها `appointments` وتاريخ التغيير يحفظ للقياس. يسجل النظام موقع وعنوان الطلب تاريخيًا كي يحافظ على معنى طلبات سابقة عند تحرير العنوان. تستخدم مفاتيح مركبة أو قيود مماثلة لمنع اختيار عنوان عميل آخر.
- UUID للمفاتيح الأساسية وFK للفروع، وفهرسة أعمدة FKs ومفاتيح RLS. مفاتيح فريدة لرقم الطلب وSKU ورمز المستودع والرصيد لكل موقع ومنتج والرقم التسلسلي حسب السياسة. قيود كمية موجبة وحجز صالح وإحداثيات ضمن المدى ومواقع أصل ووجهة مختلفة.
- `timestamptz` للأحداث مع العرض في Asia/Riyadh. الأسعار والمبالغ `numeric` بعملة SAR. أرشفة الكيانات المرجعية المرتبطة بسجل تشغيل، والحذف وفق سياسة الاحتفاظ. سجل التدقيق يضم الفاعل والكائن ونوع الحدث ومعرّف الطلب والتوقيت وفرقًا محدودًا.
- migrations مرتبة للهوية ثم التشغيل والكتالوج ثم دفتر المخزون ثم المواقع والإشعارات. تشمل السياسات والمنح وفهارس الاستعلام. تؤجل جداول الموارد البشرية والمالية والمحادثات والضمانات المتخصصة إلى اعتماد وحداتها. [ERD الأولي](ERD.md)
