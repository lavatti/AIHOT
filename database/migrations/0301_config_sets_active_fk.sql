ALTER TABLE config_sets
  ADD CONSTRAINT config_sets_active_version_fk
  FOREIGN KEY (active_version_id) REFERENCES config_versions(id) NOT VALID;
