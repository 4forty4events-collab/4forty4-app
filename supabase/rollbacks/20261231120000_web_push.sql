-- Stops closed-app alerts on the website and forgets which browsers asked. Alerts inside Purday go on.
begin; drop function public.register_web_push(text, text, text, text); drop function public.unregister_web_push(text); drop table public.web_push_subscriptions; commit;
