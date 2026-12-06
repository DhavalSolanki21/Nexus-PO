-- Use public central-bank data as the fallback so the Worker does not redistribute a provider's restricted raw feed.
UPDATE fx_settings SET fallback_provider='ecb' WHERE fallback_provider='open_er_api';
