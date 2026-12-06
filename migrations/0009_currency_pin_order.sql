-- Align the shared pinned currency order with the production specification.
UPDATE currencies SET top_rank=7 WHERE code='SGD';
UPDATE currencies SET top_rank=8 WHERE code='CNY';
UPDATE currencies SET top_rank=9 WHERE code='CAD';
UPDATE currencies SET top_rank=10 WHERE code='AUD';
