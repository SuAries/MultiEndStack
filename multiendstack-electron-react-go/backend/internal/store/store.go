package store

import _ "embed"

// Schema is applied on first database open (WAL and busy_timeout are set separately).
//
//go:embed schema.sql
var Schema string