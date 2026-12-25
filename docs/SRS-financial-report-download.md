# SRS: Financial report download (Unduh Laporan Keuangan)

> **Superseded.** This is version 0.1. The current version is [SRS-unduh-laporan-keuangan.md](SRS-unduh-laporan-keuangan.md) (Indonesian), which adds period locking and the accountant sheets.

| | |
| --- | --- |
| Product | Cuan.Co POS |
| Version | 0.1, draft for review |
| Date | 24 December 2026 |
| Status | Not approved. Section 12 lists the decisions the owner needs to confirm. |

Interface text is quoted in Indonesian because that is the app's language.

## 1. Purpose

An admin can download the business's financial statements for a chosen period as a PDF or Excel file. The file contains an income statement (Laba Rugi), a balance sheet (Neraca), a cash flow summary (Arus Kas), and notes (Catatan).

The balance sheet must balance because every recorded event has two equal sides. The app must never add a "difference" line to force the totals to match.

### 1.1 Why a download button alone is not enough

The Laporan page already has the numbers for an estimated profit. A balance sheet needs data the app does not record yet:

| Balance sheet needs | What the app has today | Gap |
| --- | --- | --- |
| Cash on a given date | One `opening_cash` value, added to the cash movements of the selected period only | Cash from before the period is ignored, so the closing balance is wrong for any period that does not start at the first transaction |
| Bank and QRIS balance | The payment method of each sale and expense | No opening balance |
| Inventory value on a given date | Current stock, current unit cost, and quantity movements | No purchase price, no payment source, no history of unit cost |
| Fixed assets | Nothing | Not recorded |
| Debts and loans | Nothing | Not recorded |
| Tax owed | Tax collected per sale | No record of tax paid to the state |
| Owner's equity | Nothing | No capital, no owner withdrawals |

This SRS therefore covers both the download and the smallest set of new records that makes the balance sheet true.

### 1.2 Terms

| Term | Meaning |
| --- | --- |
| Activation | The moment an admin saves the opening balances. The balance sheet exists from this moment on. |
| HPP | Cost of goods sold |
| Prive | Money the owner takes out for personal use |
| Tracked item | A product with stock tracking on (`tracks_stock = true`) |
| Entry | A record made by an admin that moves money, debt, or capital and is not a sale or an expense |

## 2. Scope

**In scope**

- Download of the financial statements as PDF and Excel
- Opening balance setup
- Stock purchases with price and payment source
- Reasons for stock corrections
- Entries for capital, prive, transfers, debts, loans, tax payments, and fixed assets
- Straight-line depreciation
- Correction of the cash balance on the Laporan page

**Out of scope for this version**

- Tax returns (SPT), e-Faktur, or any statement of compliance with an accounting standard
- Sales on credit at the register
- Selling or disposing of a fixed asset
- Editing or cancelling an expense (the app does not support this today)
- Closing and locking a period
- Balance sheets for dates before activation
- Combining several businesses in one report
- Scheduled or emailed reports

## 3. Users and access

| Role | Access |
| --- | --- |
| Admin | All functions in this SRS, only for businesses where they are an admin |
| Kasir | None. No button, no page, and the database rejects direct calls. |

## 4. Functional requirements

Priority: **M** = must have for release, **S** = should have, may follow shortly after.

### 4.1 Opening balances (Pengaturan, "Saldo awal neraca")

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-01 | An admin can enter opening balances: cash, bank and QRIS, receivables, supplier debt, loans, and tax owed. Each is a whole rupiah amount of zero or more. | M |
| FR-02 | An admin can list the fixed assets already owned: name, current book value, and remaining useful life in months. | M |
| FR-03 | Opening inventory is calculated, not typed: stock quantity × unit cost of every item with stock. The values are saved per item at activation. | M |
| FR-04 | If an item with stock has a unit cost of 0, setup lists it and asks the admin to fill in the cost or confirm that it is 0. | M |
| FR-05 | The app calculates opening capital as total assets minus total liabilities and shows it before saving. A negative result is allowed and shown as negative. | M |
| FR-06 | The cash field shows a suggestion: `opening_cash` + all completed cash sales − all cash expenses. The admin is asked to count the actual cash and enter that amount. | S |
| FR-07 | Activation uses the server time. It cannot be backdated and can happen only once per business. | M |
| FR-08 | After activation an admin can correct the amounts in FR-01. Opening capital is recalculated, and the old value, new value, user, and time are kept. Opening inventory cannot be edited. | S |
| FR-09 | After activation, "Saldo kas awal" in Pengaturan becomes read-only and points to the opening balance section. | M |

### 4.2 Stock purchases and corrections (Barang & Jasa)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-10 | An admin can record a stock purchase: item, quantity, total price, and payment source (Tunai, Non-tunai, or Utang). It adds stock and uses the server time. | M |
| FR-11 | A purchase updates the item's unit cost to the weighted average: (old stock × old cost + purchase price) ÷ (old stock + quantity bought). | M |
| FR-12 | Changing a stock quantity without a purchase requires a reason: "Salah hitung", "Rusak atau hilang", or "Tambahan modal pemilik". The last one is valid only for increases. | M |
| FR-13 | The initial stock of a new item requires a source: Tunai, Non-tunai, Utang, or "Tambahan modal pemilik". | M |
| FR-14 | Changing the unit cost of an item with stock records the change in inventory value: stock × (new cost − old cost). | M |
| FR-15 | After activation, an item with stock cannot be deleted. The message is: "Stok masih ada. Sesuaikan stok menjadi 0 dulu, lalu hapus barang." | M |
| FR-16 | An admin can cancel a purchase, with a reason, if the current stock is at least the quantity bought. The cancellation takes effect on the date it is made. | S |

### 4.3 Entries (Biaya page, second tab "Dana & Utang")

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-17 | An admin can record the entry types listed in section 5.2, each with a date, amount, description, and account where relevant. | M |
| FR-18 | An entry date cannot be in the future or before the activation date. | M |
| FR-19 | An admin can cancel an entry with a reason. A cancelled entry stays in the history and is left out of every report. | M |
| FR-20 | Paying a supplier debt, loan, or receivable cannot exceed the outstanding amount. | M |
| FR-21 | The expense form states that stock purchases, loan principal, tax payments, and prive are not expenses, and links to the correct form. | M |
| FR-22 | After activation, the expense form rejects dates before the activation date. | M |

### 4.4 Download (Laporan)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-23 | The Laporan page has an "Unduh laporan" button for admins. It opens a dialog with the period and format. | M |
| FR-24 | Period choices: Bulan ini, Bulan lalu, Tahun ini, and Atur sendiri. The dialog starts with the dates selected on the page. The end date cannot be later than today. | M |
| FR-25 | Format choices: PDF and Excel (.xlsx). | M |
| FR-26 | Every download reads fresh data from the server. It does not reuse the numbers on the screen. | M |
| FR-27 | Before activation, the dialog explains that the balance sheet needs opening balances and offers "Isi saldo awal" and "Unduh laba rugi saja". The second option uses the current Laporan calculation and is titled "Perkiraan Laba Rugi". | M |
| FR-28 | If the period starts before activation, the dialog offers to move the start date to the activation date or to download "Perkiraan Laba Rugi" only. | M |
| FR-29 | The server compares total assets with total liabilities and equity. If they differ by any amount, no file is created. The dialog shows the difference and asks the admin to report it. | M |
| FR-30 | The server compares the inventory account with the sum of stock × unit cost, using current values. A difference above the rounding tolerance (section 5.4) does not block the download but appears in the dialog and in the notes. | M |
| FR-31 | File name: `laporan-keuangan-<business>-<from>-<to>.pdf` or `.xlsx`. The business name is lower case, with every character other than letters and digits replaced by a hyphen. | M |
| FR-32 | A period with no transactions still produces a valid report. Its balance sheet shows the balances carried forward. | M |
| FR-33 | While the file is being made, the button shows progress and cannot be pressed again. On failure the dialog stays open, keeps the choices, and shows the reason with "Coba lagi". | M |
| FR-34 | After activation, the "Kas tunai" section on the Laporan page uses the balances from this SRS, so the page and the file show the same cash. | M |

## 5. Accounting rules

### 5.1 Accounts

| Group | Accounts |
| --- | --- |
| Current assets | Kas tunai; Bank dan QRIS; Piutang; Persediaan |
| Fixed assets | Aset tetap; Akumulasi penyusutan (negative) |
| Liabilities | Utang usaha; Utang pajak; Utang pinjaman |
| Equity | Modal awal; Tambahan modal; Prive (negative); Koreksi sebelum aktivasi; Laba ditahan; Laba periode ini |
| Income | Penjualan; Diskon (negative); Pendapatan lain |
| Costs | HPP; Biaya operasional, by category; Penyusutan; Selisih persediaan; Selisih kas |

"Laba periode ini" is the profit within the chosen period. "Laba ditahan" is all profit from activation until the day before the period starts.

### 5.2 How each event is recorded

"Money account" means Kas tunai for Tunai, and Bank dan QRIS for Non-tunai and QRIS.

| Event | Debit | Credit |
| --- | --- | --- |
| Completed sale | Money account: total. Diskon: discount. | Penjualan: subtotal. Utang pajak: tax. |
| Cost of tracked items sold | HPP: quantity × unit cost saved on the sale | Persediaan |
| Expense | Biaya operasional | Money account |
| Stock purchase | Persediaan | Money account or Utang usaha |
| Stock correction, decrease | Selisih persediaan | Persediaan |
| Stock correction, increase | Persediaan | Selisih persediaan |
| Stock added by the owner | Persediaan | Tambahan modal |
| Unit cost raised | Persediaan | Selisih persediaan |
| Unit cost lowered | Selisih persediaan | Persediaan |
| Setor modal | Money account | Tambahan modal |
| Prive | Prive | Money account |
| Pindah dana | Receiving money account | Sending money account |
| Bayar utang usaha | Utang usaha | Money account |
| Terima piutang | Money account | Piutang |
| Terima pinjaman | Money account | Utang pinjaman |
| Bayar pokok pinjaman (interest is an expense) | Utang pinjaman | Money account |
| Setor pajak | Utang pajak | Money account |
| Beli aset tetap | Aset tetap | Money account or Utang usaha |
| Monthly depreciation | Penyusutan | Akumulasi penyusutan |
| Cash count is higher than recorded | Money account | Pendapatan lain |
| Cash count is lower than recorded | Selisih kas | Money account |

### 5.3 Rules

- **AR-01 Dates.** Days follow Asia/Jakarta time, as the current reports do. A balance sheet covers everything up to the end of the last day, or up to the moment of download if that day is today.
- **AR-02 What counts.** Sales and stock movements count if they were created after activation. Expenses count if they were both dated on or after the activation date and recorded after activation.
- **AR-03 Cancelled sales.** A sale made after activation and later cancelled is removed from its original date, together with both of its stock movements. This matches the Laporan page. A report for the same period can therefore change after a cancellation, and the notes say so.
- **AR-04 Cancelled sales from before activation.** These are recorded on the cancellation date: credit the money account with the total, debit Persediaan with the cost, debit Utang pajak with the tax, and put the remainder in Koreksi sebelum aktivasi.
- **AR-05 Returned stock.** If the unit cost changed between a sale and its cancellation, the value difference on the returned stock goes to Selisih persediaan on the cancellation date.
- **AR-06 Untracked items and services.** Their catalogue cost is an estimate, and no stock or payment stands behind it. It does not enter HPP. The real cost enters when the admin records it under Biaya. Counting both would deduct the same cost twice.
- **AR-07 Link to the page.** The Laporan page still shows "Perkiraan laba". The notes list each step from that figure to the profit in the statements: untracked item cost, stock corrections, depreciation, cash differences, other income, and, if the period includes the activation day, sales and expenses from before the activation time.
- **AR-08 Tax collected.** Tax on sales is a debt, not income.
- **AR-09 QRIS.** QRIS money is counted as received at the moment of sale. Provider fees are recorded as an expense.
- **AR-10 Depreciation.** Straight-line with no residual value, recorded on the last day of each month, starting in the month of purchase or activation. The last month takes the rounding remainder. A useful life of 0 means the asset is not depreciated, for example land.
- **AR-11 Cancelled purchases.** Stock leaves at the current unit cost and the full price returns to the original account. The difference goes to Selisih persediaan.
- **AR-12 Negative balances.** A negative money or debt account is allowed. It is shown as negative and listed in the notes, because it usually means that a record is missing.

### 5.4 Rounding

Every recorded amount is a whole rupiah. HPP is rounded per sale line. Unit cost keeps two decimals, so the inventory check in FR-30 allows a difference of Rp 1 per stock movement and unit cost change since activation.

## 6. Report contents

### 6.1 Every statement

- Business name, address, and phone from Pengaturan, plus the logo in the PDF if there is one
- Statement title and date: a period for Laba Rugi and Arus Kas ("1 sampai 31 Januari 2027"), a single date for Neraca ("Per 31 Januari 2027")
- "Dalam rupiah"
- Time of download and the name of the admin
- Page number and page count in the PDF
- "Disusun dari catatan aplikasi, belum diaudit."

### 6.2 Example, also used as acceptance test AT-01

**Opening balances on 1 January 2027:** cash 1.000.000; bank 2.000.000; one tracked item with 20 units at 10.000. Opening capital is 3.200.000. The sales tax setting is 10%.

**January, in this order:**

1. Buy 10 units for 130.000 in cash. The unit cost becomes 11.000.
2. Sell 12 units at 20.000 in cash, with a 10.000 discount.
3. Sell 4 units at 20.000 through QRIS.
4. Sell 1 unit in cash, then cancel the sale.
5. Pay 40.000 for electricity in cash.
6. Write off 1 broken unit.
7. The owner takes 100.000 in cash.
8. Buy a display rack for 600.000 by transfer, with a useful life of 60 months.

**Laporan Laba Rugi, 1 sampai 31 Januari 2027**

| | Rp |
| --- | ---: |
| Penjualan | 320.000 |
| Diskon | (10.000) |
| **Penjualan bersih** | **310.000** |
| HPP | (176.000) |
| **Laba kotor** | **134.000** |
| Biaya operasional: Listrik | (40.000) |
| Penyusutan | (10.000) |
| Selisih persediaan | (11.000) |
| **Laba bersih** | **73.000** |

**Neraca per 31 Januari 2027**

| Aset | Rp | Kewajiban dan modal | Rp |
| --- | ---: | --- | ---: |
| Kas tunai | 983.000 | Utang usaha | 0 |
| Bank dan QRIS | 1.488.000 | Utang pajak | 31.000 |
| Piutang | 0 | Utang pinjaman | 0 |
| Persediaan | 143.000 | **Total kewajiban** | **31.000** |
| **Total aset lancar** | **2.614.000** | Modal awal | 3.200.000 |
| Aset tetap | 600.000 | Prive | (100.000) |
| Akumulasi penyusutan | (10.000) | Laba ditahan | 0 |
| **Total aset tetap** | **590.000** | Laba periode ini | 73.000 |
| | | **Total modal** | **3.173.000** |
| **Total aset** | **3.204.000** | **Total kewajiban dan modal** | **3.204.000** |

**Arus Kas, 1 sampai 31 Januari 2027**

| | Rp |
| --- | ---: |
| Penerimaan dari pelanggan | 341.000 |
| Pembelian stok | (130.000) |
| Biaya operasional | (40.000) |
| **Kas dari kegiatan usaha** | **171.000** |
| Pembelian aset tetap | (600.000) |
| **Kas dari investasi** | **(600.000)** |
| Prive | (100.000) |
| **Kas dari pendanaan** | **(100.000)** |
| **Perubahan kas** | **(529.000)** |
| Saldo awal, tunai dan bank | 3.000.000 |
| **Saldo akhir, tunai dan bank** | **2.471.000** |

### 6.3 Cash flow grouping

| Group | Events |
| --- | --- |
| Usaha | Sales, expenses, stock purchases, supplier debt payments for stock, receivables, tax payments, cash count differences, refunds for sales made before activation |
| Investasi | Fixed asset purchases, and later payments of the debt for them |
| Pendanaan | Capital added, prive, loans received, loan principal paid |

Moving money between cash and bank is left out because the total does not change. "Bayar utang usaha" asks whether the debt was for stock or for a fixed asset, so the payment lands in the right group.

### 6.4 Notes (Catatan)

1. How the figures are made: AR-03, AR-06, AR-09, and AR-10 in plain language
2. Activation date. If the period includes that day, the notes state the exact time counting started.
3. Steps from "Perkiraan laba" to "Laba bersih" (AR-07)
4. Fixed asset list: name, purchase date, price, accumulated depreciation, book value
5. Warnings, if any: negative balances and inventory differences

### 6.5 PDF and Excel

| | PDF | Excel |
| --- | --- | --- |
| Layout | A4 portrait, one statement per page start | One sheet each: Laba Rugi, Neraca, Arus Kas, Catatan, Transaksi, Biaya, Dana & Utang |
| Numbers | 1.234.567, negatives in parentheses | Real numeric cells with a thousands format, negatives in parentheses |
| Totals | Printed values | Formulas, so the reader can trace them |
| Long lists | Not included | Transaction, expense, and entry rows for the period |

Text typed by users is always written to Excel as text, never as a formula, even if it starts with `=`, `+`, `-`, or `@`.

## 7. Interface states

| State | Behaviour |
| --- | --- |
| Not activated | FR-27 |
| Period before activation | FR-28 |
| Preparing | Progress on the button; the dialog can be closed, which cancels the download |
| Done | The file downloads and a toast confirms: "Laporan diunduh." |
| Connection lost or server error | FR-33 |
| Statements do not balance | FR-29 |
| Access removed while the page is open | "Akses ke usaha ini ditolak." |

The new screens follow `DESIGN.md`, work at 360 px width without sideways scrolling, and can be used with the keyboard alone.

## 8. Data requirements

Names are proposals. All new tables have a `business_id`, Row Level Security, and read access for admins only.

| Table | Change |
| --- | --- |
| `financial_openings` (new) | One row per business: activation time, opening amounts, user |
| `financial_opening_items` (new) | Opening quantity and unit cost per item |
| `financial_opening_changes` (new) | History for FR-08 |
| `stock_purchases` (new) | Item, quantity, total price, payment source, cancellation fields |
| `financial_entries` (new) | Type, date, amount, accounts, description, cancellation fields |
| `fixed_assets` (new) | Name, start date, price or book value, useful life, link to its entry |
| `inventory_value_changes` (new) | Value changes without a quantity change: FR-14, AR-05, AR-11, and average cost rounding |
| `stock_movements` | Add `unit_cost` and `reason`, and allow the types `purchase` and `purchase_cancelled` |

| Database function | Purpose |
| --- | --- |
| `activate_financial_report` | FR-01 to FR-07 in one transaction |
| `record_stock_purchase`, `cancel_stock_purchase` | FR-10, FR-11, FR-16 |
| `record_financial_entry`, `cancel_financial_entry` | FR-17 to FR-20 |
| `adjust_stock` | Add the reason from FR-12. A call without one, from an older open tab, counts as "Salah hitung". |
| `cancel_sale` | Add AR-04 and AR-05 |
| `get_financial_report(business, from, to)` | Returns every statement, check, and Excel row in one response |

`get_financial_report` must run on the server. The app cannot calculate this itself: archived items are hidden from it, and API responses stop at 1,000 rows.

Unit cost can also be updated directly on `catalog_items`, so FR-14 needs a database trigger. A check in the form alone would miss those updates.

## 9. Non-functional requirements

| ID | Requirement |
| --- | --- |
| NFR-01 | Every new database function checks that the caller is an admin of the business and fails with code `42501` otherwise. |
| NFR-02 | All numbers in one report come from one consistent database snapshot. |
| NFR-03 | Purchases, sales, and corrections of the same item lock its row, so that simultaneous changes cannot corrupt the average cost. |
| NFR-04 | Target: a one-year report with 10,000 sales is ready within 15 seconds on a 10 Mbps connection. This must be measured before release. |
| NFR-05 | PDF and Excel code loads only when a download starts, so the register opens as fast as before. |
| NFR-06 | The file is made in the browser and is not stored on or sent to another service. |
| NFR-07 | The files open without a repair warning in current Excel, Google Sheets, and LibreOffice. The PDF opens in Chrome, Edge, and on Android. |
| NFR-08 | `npm run dev:mock` supports every new function with example data. |
| NFR-09 | Migrations do not change existing sales, expenses, or stock quantities. |

## 10. Acceptance tests

| ID | Test | Expected result |
| --- | --- | --- |
| AT-01 | Enter the example in section 6.2 | Every figure matches in both PDF and Excel |
| AT-02 | Record each event in section 5.2 once, with a report after each | The balance sheet balances every time |
| AT-03 | Download January and then February | February's opening cash equals January's closing cash; January's profit appears in Laba ditahan |
| AT-04 | Cancel a January sale in February, then download January again | The sale is gone from January and the balance sheet balances |
| AT-05 | Cancel a sale made before activation | The refund, the returned stock, and Koreksi sebelum aktivasi follow AR-04 |
| AT-06 | Buy stock at a new price between a sale and its cancellation | The inventory account equals stock × unit cost within tolerance |
| AT-07 | Raise the unit cost of an item with stock | Persediaan and Selisih persediaan change by the same amount |
| AT-08 | Sell a service with a catalogue cost and record its real cost under Biaya | The cost is deducted once; the notes show the step |
| AT-09 | Delete an item that has stock | Rejected with the message in FR-15 |
| AT-10 | Call each new function as a kasir and as an admin of another business | Error `42501`, no data returned |
| AT-11 | Make a sale at 23:59 and another at 00:01 Jakarta time on a month boundary | Each falls in its own month |
| AT-12 | Download before activation, and for a period that starts before it | FR-27 and FR-28 |
| AT-13 | Force an unbalanced result in a test database | No file is created and the difference is shown |
| AT-14 | Use the business name `Toko "A/B"` and an item named `=1+1` | The file name is valid and Excel shows `=1+1` as text |
| AT-15 | Disconnect the network during a download, reconnect, and retry | The choices are kept and the retry works |
| AT-16 | Download a year with more than 1,000 sales | The Excel rows add up to the statement |
| AT-17 | Two admins buy the same item at the same time | Stock and average cost include both purchases |

## 11. Delivery order

| Phase | Contents | Useful on its own because |
| --- | --- | --- |
| 1 | Tables, activation, purchases, stock reasons, entries, fixed assets | Records start building up. Purchases and debts from before this phase cannot be reconstructed later. |
| 2 | `get_financial_report`, its checks, and corrected cash on the Laporan page | The numbers can be tested before any file design |
| 3 | PDF and Excel download | Completes the request |

Phase 1 must reach the database before the matching frontend is published, as with earlier migrations.

## 12. Decisions to confirm

The SRS is written with the proposed answers. A different answer changes the listed requirements.

| # | Question | Proposed | Affects |
| --- | --- | --- | --- |
| D1 | When does the balance sheet start? | From activation, not backdated, because past purchase prices and payments were never recorded | FR-07, FR-28 |
| D2 | How is the cost of services and untracked items counted? | Only when recorded under Biaya | AR-06 |
| D3 | Where does a cancelled sale show up? | It disappears from its original date, as on the current Laporan page | AR-03 |
| D4 | Which formats? | PDF for reading and printing, Excel for the accountant | FR-25 |
| D5 | Is depreciation needed? | Yes, straight-line. Without it, equipment stays at its purchase price forever. | AR-10 |
| D6 | Will the report be given to a bank or the tax office? | Assumed to be for internal use. Otherwise an accountant should review sections 5 and 6 before development. | Sections 5, 6 |
