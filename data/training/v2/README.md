# Version 2 query dataset

Run `npm run generate:training:v2` to reproduce ignored `generated/` data.
Tracked manifest/samples record disjoint styles/templates, material-balanced
sampling, source corpus hash and exact evaluation-text exclusions. No handwritten
filter answers are training inputs. BIO roles include gift and material (21 labels).
The generator preserves UTF-16 offsets and expected structured filters from its
annotated segments for supported synthetic examples. Origin styles ground the
material/color/category vocabulary; combinations need not have a purchasable match.
See `docs/gift-material-training.md` for validation and limitations.
