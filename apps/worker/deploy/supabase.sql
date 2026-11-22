BEGIN;

CREATE ROLE hermes_ranked_worker LOGIN;
CREATE SCHEMA hermes_ranked;

REVOKE ALL ON SCHEMA hermes_ranked FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE, CREATE ON SCHEMA hermes_ranked TO hermes_ranked_worker;
ALTER ROLE hermes_ranked_worker SET search_path = hermes_ranked;

COMMIT;
