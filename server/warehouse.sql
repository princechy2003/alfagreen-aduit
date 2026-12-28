-- Apply once to the selected ERP database. Keep all existing stock in place.
INSERT INTO branches(id,name,code,status)
SELECT 'central_warehouse','Central warehouse','HQ','active'
WHERE NOT EXISTS (SELECT 1 FROM branches WHERE id='central_warehouse');
