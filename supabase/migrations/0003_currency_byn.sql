-- Валюта по умолчанию — белорусский рубль.
alter table families alter column currency set default 'р.';
update families set currency = 'р.' where currency = '₽';
