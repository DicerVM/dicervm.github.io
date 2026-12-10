# OpenAPI spec

* [Download openapi.yaml](/openapi.yaml)

The file is an OpenAPI 3.0 description of the REST API. Load it into a client generator, Swagger Editor or Postman.

It does not list every route. `GET /vm/HOSTNAME`, the tag routes, commits and forks, `POST /daemon/shutdown` and `GET /proxy/v1/info` are missing, and a few shapes differ from what the daemon serves:

* `mtime` in filesystem entries is an RFC 3339 string, not an integer.
* `GET /node/HOSTNAME/stats` returns an array.
* `POST /vm/HOSTNAME/shutdown` takes the action in the query string or a JSON body, plus `force`.

The [REST API reference](/docs/reference/api) covers all routes.
