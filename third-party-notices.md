# Third-Party Notices

This project is licensed under the Apache License, Version 2.0 (see [LICENSE](LICENSE) and [NOTICE](NOTICE)).

## Mini Program Runtime

No third-party npm packages are bundled into the WeChat Mini Program runtime.
The runtime bundles the following vendored third-party artwork:

| Component | Version | Copyright | License | Source |
| --- | --- | --- | --- | --- |
| Lucide icons (`image/icons/*.svg`) | v1.0.0 | Copyright (c) Lucide Contributors 2026; portions Copyright (c) 2013-2026 Cole Bemis (Feather, MIT) | ISC | `https://github.com/lucide-icons/lucide` |

Translated place names are adapted from GeoNames (`https://www.geonames.org/`) under the [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/) licence; see [`docs/location-names.md`](docs/location-names.md).

## Development Tooling

The following development-only packages (`devDependencies` in `package.json`, pinned in `package-lock.json`) are used for linting and formatting and are excluded from the Mini Program runtime package:

| Package | License | Purpose |
| --- | --- | --- |
| `eslint` | MIT | JavaScript static analysis and lint checks |
| `prettier` | MIT | Code formatting verification |

Full license texts and transitive dependency metadata for development tooling are resolved via `package-lock.json` during `npm ci`.
