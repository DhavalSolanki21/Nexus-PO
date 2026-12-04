-- Bootstrap the base currency and priority list before creating the default company.
INSERT OR IGNORE INTO currencies(code,name,symbol,decimals,is_top,top_rank) VALUES
('INR','Indian Rupee','₹',2,1,1),('USD','US Dollar','$',2,1,2),('EUR','Euro','€',2,1,3),
('GBP','British Pound','£',2,1,4),('AED','UAE Dirham','د.إ',2,1,5),('JPY','Japanese Yen','¥',0,1,6),
('CNY','Chinese Yuan','¥',2,1,7),('SGD','Singapore Dollar','S$',2,1,8),('AUD','Australian Dollar','A$',2,1,9),
('CAD','Canadian Dollar','C$',2,1,10),('CHF','Swiss Franc','CHF',2,1,11),('SAR','Saudi Riyal','﷼',2,1,12),
('BHD','Bahraini Dinar','BD',3,0,NULL),('IQD','Iraqi Dinar','د.ع',3,0,NULL),('JOD','Jordanian Dinar','JD',3,0,NULL),
('KWD','Kuwaiti Dinar','KD',3,0,NULL),('LYD','Libyan Dinar','LD',3,0,NULL),('OMR','Omani Rial','ر.ع.',3,0,NULL),
('TND','Tunisian Dinar','د.ت',3,0,NULL),('BIF','Burundian Franc','FBu',0,0,NULL),('CLP','Chilean Peso','$',0,0,NULL),
('DJF','Djiboutian Franc','Fdj',0,0,NULL),('GNF','Guinean Franc','FG',0,0,NULL),('ISK','Icelandic Krona','kr',0,0,NULL),
('KMF','Comorian Franc','CF',0,0,NULL),('KRW','South Korean Won','₩',0,0,NULL),('PYG','Paraguayan Guarani','₲',0,0,NULL),
('RWF','Rwandan Franc','RF',0,0,NULL),('UGX','Ugandan Shilling','USh',0,0,NULL),('VND','Vietnamese Dong','₫',0,0,NULL),
('VUV','Vanuatu Vatu','VT',0,0,NULL),('XAF','Central African CFA Franc','FCFA',0,0,NULL),
('XOF','West African CFA Franc','CFA',0,0,NULL),('XPF','CFP Franc','₣',0,0,NULL);

INSERT OR IGNORE INTO companies(id,legal_name,trade_name)
VALUES ('nexus-engitech','Nexus Engitech','Nexus Engitech');

INSERT OR IGNORE INTO role_permissions(role,module,action,allowed) VALUES
('admin','*','*',1),
('manager','customers','create',1),('manager','customers','read',1),('manager','customers','update',1),('manager','customers','cancel',1),
('manager','vendors','create',1),('manager','vendors','read',1),('manager','vendors','update',1),('manager','vendors','cancel',1),
('manager','sales_orders','create',1),('manager','sales_orders','read',1),('manager','sales_orders','update',1),('manager','sales_orders','post',1),('manager','sales_orders','approve',1),('manager','sales_orders','cancel',1),
('manager','releases','create',1),('manager','releases','read',1),('manager','releases','update',1),('manager','releases','post',1),('manager','releases','approve',1),('manager','releases','cancel',1),
('sales','customers','create',1),('sales','customers','read',1),('sales','customers','update',1),
('sales','sales_orders','create',1),('sales','sales_orders','read',1),('sales','sales_orders','update',1),('sales','sales_orders','post',1),('sales','proforma','create',1),('sales','proforma','read',1),
('dispatch','releases','create',1),('dispatch','releases','read',1),('dispatch','releases','update',1),('dispatch','releases','post',1),('dispatch','packing_lists','create',1),('dispatch','packing_lists','read',1),('dispatch','grn','create',1),('dispatch','grn','read',1),
('purchase','vendors','create',1),('purchase','vendors','read',1),('purchase','vendors','update',1),('purchase','purchase_orders','create',1),('purchase','purchase_orders','read',1),('purchase','purchase_orders','update',1),('purchase','purchase_orders','post',1),('purchase','grn','read',1),('purchase','vendor_bills','read',1),
('accounts','customers','read',1),('accounts','customers','update',1),('accounts','vendors','read',1),('accounts','vendors','update',1),('accounts','invoices','create',1),('accounts','invoices','read',1),('accounts','invoices','update',1),('accounts','invoices','post',1),('accounts','invoices','cancel',1),('accounts','payments','create',1),('accounts','payments','read',1),('accounts','payments','update',1),('accounts','payments','post',1),('accounts','payments','cancel',1),('accounts','exchange_rates','create',1),('accounts','exchange_rates','read',1),('accounts','exchange_rates','update',1),
('viewer','*','read',1),
('admin','audit_log','read',1),('manager','audit_log','read',1),('accounts','audit_log','read',1),('viewer','audit_log','read',1);

INSERT OR IGNORE INTO role_permissions(role,module,action,allowed) VALUES
('manager','exchange_rates','read',1),('sales','exchange_rates','read',1),('dispatch','exchange_rates','read',1),
('purchase','exchange_rates','read',1),('accounts','exchange_rates','read',1),('viewer','exchange_rates','read',1);

INSERT OR IGNORE INTO number_series(id,company_id,doc_type,fy_label,prefix,pattern,next_number,padding,is_gapless)
VALUES
('series-sales_order-2026-27','nexus-engitech','sales_order','2026-27','NE/SO/','{FY}/{####}',1,4,0),
('series-release-2026-27','nexus-engitech','release','2026-27','NE/DSP/','{FY}/{####}',1,4,0),
('series-packing_list-2026-27','nexus-engitech','packing_list','2026-27','NE/PL/','{FY}/{####}',1,4,0),
('series-tax_invoice-2026-27','nexus-engitech','tax_invoice','2026-27','NE/','{FY2}/{####}',1,4,1),
('series-export_invoice-2026-27','nexus-engitech','export_invoice','2026-27','NE/EXP/','{FY2}/{###}',1,3,1),
('series-proforma-2026-27','nexus-engitech','proforma','2026-27','NE/PI/','{FY}/{####}',1,4,0),
('series-credit_note-2026-27','nexus-engitech','credit_note','2026-27','NE/CN/','{FY2}/{###}',1,3,1),
('series-purchase_order-2026-27','nexus-engitech','purchase_order','2026-27','NE/PO/','{FY}/{####}',1,4,0),
('series-grn-2026-27','nexus-engitech','grn','2026-27','NE/GRN/','{FY}/{####}',1,4,0),
('series-vendor_bill-2026-27','nexus-engitech','vendor_bill','2026-27','NE/VB/','{FY}/{####}',1,4,0),
('series-receipt-2026-27','nexus-engitech','receipt','2026-27','NE/RC/','{FY}/{####}',1,4,0),
('series-vendor_payment-2026-27','nexus-engitech','vendor_payment','2026-27','NE/VP/','{FY}/{####}',1,4,0),
('series-adjustment-2026-27','nexus-engitech','adjustment','2026-27','NE/ADJ/','{FY}/{####}',1,4,0);
