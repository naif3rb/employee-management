# ERD المقترح

يعرض الرسم العلاقات المركزية. تفاصيل السجلات المساندة والقيود في [تصميم قاعدة البيانات](DATABASE.md).

الجداول المطبقة في أساس المرحلة 04 هي فقط المبيّنة أدناه. بقية الرسم تصور لاحق ولم تطبق بعد.

```mermaid
erDiagram
  AUTH_USERS ||--o| MEMBERS : identifies
  CUSTOMERS ||--o{ CUSTOMER_CONTACTS : contacts
  CUSTOMERS ||--o{ PROJECTS : commissions
  CUSTOMERS ||--o{ ORDERS : submits
  PROJECTS o|--o{ ORDERS : groups
  ORDERS ||--|{ ORDER_ITEMS : requests
  PRODUCTS ||--o{ ORDER_ITEMS : specifies
  WAREHOUSES ||--o{ INVENTORY_MOVEMENTS : records
  PRODUCTS ||--o{ INVENTORY_MOVEMENTS : moves
  AUTH_USERS o|--o{ AUDIT_EVENTS : acts
```

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : identifies
  PROFILES ||--|| USER_ROLES : assigned
  ROLES ||--o{ USER_ROLES : grants
  ROLES ||--o{ ROLE_PERMISSIONS : defines
  PERMISSIONS ||--o{ ROLE_PERMISSIONS : lists
  PROFILES ||--o| EMPLOYEES : represents
  EMPLOYEES ||--o{ TEAM_MEMBERS : joins
  TEAMS ||--o{ TEAM_MEMBERS : groups
  CUSTOMERS ||--o{ CUSTOMER_ADDRESSES : owns
  CUSTOMERS ||--o{ PROJECTS : commissions
  CUSTOMERS ||--o{ ORDERS : submits
  CUSTOMER_ADDRESSES o|--o{ ORDERS : locates
  PROJECTS o|--o{ ORDERS : groups
  ORDERS ||--o{ ORDER_ITEMS : requests
  ORDERS ||--o{ ORDER_STATUS_HISTORY : records
  PRODUCTS ||--o{ ORDER_ITEMS : modeled
  ORDERS ||--o{ TASKS : schedules
  TASKS ||--o{ APPOINTMENTS : dated
  TASKS ||--o{ TASK_ASSIGNMENTS : assigns
  EMPLOYEES ||--o{ TASK_ASSIGNMENTS : receives
  TASK_ASSIGNMENTS ||--o{ TASK_ALLOCATIONS : apportions
  ORDER_ITEMS ||--o{ TASK_ALLOCATIONS : allocates
  TASKS ||--o{ FIELD_ISSUES : reports
  TASK_ASSIGNMENTS ||--o{ INSTALLATIONS : performs
  ORDERS ||--o{ INSTALLATION_DOORS : contains
  INSTALLATIONS ||--o{ INSTALLATION_ITEMS : documents
  INSTALLATION_DOORS o|--o{ INSTALLATION_ITEMS : installed
  INSTALLATIONS ||--o{ INSTALLATION_PHOTOS : records
  PRODUCTS ||--o{ PRODUCT_SERIALS : serializes
  WAREHOUSES o|--o{ STOCK_LOCATIONS : stores
  EMPLOYEES o|--o{ STOCK_LOCATIONS : holds
  STOCK_LOCATIONS ||--o{ STOCK_BALANCES : balances
  PRODUCTS ||--o{ STOCK_BALANCES : counted
  ORDERS ||--o{ STOCK_RESERVATIONS : reserves
  STOCK_LOCATIONS ||--o{ STOCK_RESERVATIONS : supplies
  PRODUCTS ||--o{ STOCK_RESERVATIONS : reserved
  STOCK_LOCATIONS ||--o{ STOCK_MOVEMENTS : source
  STOCK_LOCATIONS ||--o{ STOCK_MOVEMENTS : destination
  STOCK_MOVEMENTS ||--|{ STOCK_MOVEMENT_ITEMS : contains
  PRODUCTS ||--o{ STOCK_MOVEMENT_ITEMS : moves
  PRODUCT_SERIALS o|--o{ STOCK_MOVEMENT_ITEMS : tracks
  STOCK_MOVEMENT_ITEMS o|--o| INSTALLATION_ITEMS : posts
  ORDERS ||--o{ ORDER_AGREEMENTS : agrees
  ORDER_AGREEMENTS ||--o{ AGREEMENT_ITEMS : details
  ORDER_AGREEMENTS ||--o{ PAYMENT_SCHEDULES : schedules
  ORDERS ||--o{ PAYMENTS : collects
  PAYMENTS o|--o{ PAYMENTS : refunds
  PAYMENTS ||--o{ PAYMENT_ALLOCATIONS : distributes
  PAYMENT_SCHEDULES ||--o{ PAYMENT_ALLOCATIONS : settles
  ORDERS o|--o{ EXPENSES : incurs
  EMPLOYEES ||--o{ EMPLOYEE_LOCATIONS : reports
  EMPLOYEES ||--o{ ATTENDANCE_RECORDS : attends
  EMPLOYEES ||--o{ LEAVE_REQUESTS : requests
  PROFILES ||--o{ NOTIFICATIONS : receives
  PROFILES o|--o{ AUDIT_LOGS : acts
```
تحديث 28 نوفمبر: توسع المخطط المطبق بعد أساس 04 بترحيل workflow_foundation؛ جدول العلاقات الفعلية وحدود صلاحياته في [تصميم قاعدة البيانات](DATABASE.md#ترحيل-workflow_foundation-المطبق).
