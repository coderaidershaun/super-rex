// Hidden acceptance script of request R2 (parse_stock and ImportError): runs the Rust tests of acceptance/r2 on a copy of a result and prints pass and fail counts.
// Usage: node tests/fixtures/gate-b/acceptance/r2.ts start | dir <folder> | git <repo> <ref> | diff <patch file> [--out <json file>]
import { acceptMain } from './hidden.ts'

acceptMain('R2', process.argv.slice(2))
