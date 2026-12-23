# clients — ulash (B3, sahifalarni bo'lish)

Mijoz kartasi: `clients/:id/:tab?` (bitta marshrut, ixtiyoriy segment — tab almashganda karta qayta
yaratilmaydi). Tab bo'laklari: `cars`, `shop`, `purchases`, `complaints`, `requests`, `history`,
`extra` (kompaniya maydonlari). Ota — `/clients` (`listPath`), sarlavha `nav:clients` (brauzer tabi —
mijoz ismi). Noma'lum yoki bu mijozda yo'q bo'lak — `/clients/:id` ga (replace).
