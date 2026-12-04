# Exile Desk Economy

Shared hourly PoE2 Currency and Unique price snapshot for Exile Desk.

The scheduled job reads the documented [poe.ninja Economy API](https://poe.ninja/docs/api), preserves HTTP validators across runs, and publishes only the normalized active-league JSON. A failed refresh leaves the previous publication in place.
