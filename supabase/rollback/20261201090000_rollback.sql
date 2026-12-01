-- Rollback of 20261201090000_text_array_is_distinct_service_role.sql (brings back the service-role write failures).
revoke execute on function private.text_array_is_distinct(text[]) from service_role;
