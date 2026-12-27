ALTER TABLE promo_slots ADD CONSTRAINT promo_slots_slot_number_check CHECK (slot_number BETWEEN 1 AND 5) NOT VALID;
