"""Build scans.json offline from the reviewed Antscan workbook, using Python 3."""

# Attribution for scans.json
# Antscan project, Antscan metadata, CC BY 4.0
# https://creativecommons.org/licenses/by/4.0/
# https://www.antscan.info/species-list-scans
# https://www.antscan.info/s/antscan_metadata-b4ne.xlsx
# Related publication in Nature Methods
# https://www.nature.com/articles/s41592-026-03005-0
# Adaptations include a column subset, renamed fields, normalized whitespace,
# empty missing values, canonical DOI URLs and combined condition notes with
# one observer credit removed. Each scan retains its individual source DOI
# where available. Rows marked no_scan describe specimens without scans.

from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
SOURCE = HERE / "downloads" / "ants.xlsx"
# Review any replacement workbook, especially its free-text notes, before export.
REVIEWED_SHA256 = "5bcd363de4e71552c4bcd7ae6379d45226e36a157979a0ecccc74fec2041f843"
FIELDS = {
    "id": "specimen_code", "name": "Name", "genus": "Genus", "species": "Species",
    "status": "Status", "caste": "caste", "detail": "caste_detail",
    "subfamily": "Subfamily", "voxel": "voxel_size", "doi": "doi",
    "problem": "problems_other", "scan": "vial_label",
}


def rows():
    if sha256(SOURCE.read_bytes()).hexdigest() != REVIEWED_SHA256:
        raise ValueError("Unexpected workbook. Review the metadata before indexing.")
    with ZipFile(SOURCE) as workbook:
        strings = ["".join(node.itertext()).strip()
                   for node in ET.fromstring(workbook.read("xl/sharedStrings.xml"))]
        sheet = ET.fromstring(workbook.read("xl/worksheets/sheet1.xml"))
    header, *specimens = sheet.findall(".//{*}row")

    def cells(row):
        for cell in row.findall("{*}c"):
            col = cell.attrib["r"].rstrip("0123456789")
            value = cell.findtext("{*}v", "")
            if cell.get("t") == "s":
                value = strings[int(value)]
            yield col, "" if value in ("N/A", "NA") else value

    columns = {label: col for col, label in cells(header)}
    for specimen in specimens:
        values = dict(cells(specimen))
        if values.get(columns["license"]) != "CC BY 4.0":
            raise ValueError("Unexpected license")
        record = {field: values.get(columns[label], "") for field, label in FIELDS.items()}
        record["doi"] = record["doi"].replace("https://dx.doi.org/", "https://doi.org/")
        issue = re.sub(r" \(noted [^)]+\)", "", record["problem"])
        determination = values.get(columns["problems_det"], "")
        record["problem"] = "; ".join(filter(None, (determination, issue)))
        yield record


def main():
    records = list(rows())
    ids = {r["id"] for r in records}
    if "" in ids or len(ids) != len(records):
        raise ValueError("Missing or duplicate specimen codes")
    print(len(records), "unique specimens,", sum(bool(r["doi"]) for r in records), "DOIs")
    print("Castes", dict(Counter(r["caste"] for r in records)))
    for taxon in ("Lasius niger", "Myrmica rubra", "Atta", "Pheidole"):
        field = "name" if " " in taxon else "genus"
        matches = [r for r in records if r[field] == taxon]
        print(taxon, len(matches), dict(Counter(r["caste"] for r in matches)))
    # A line per specimen allows simple literal searches even without a JSON tool.
    lines = (json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in records)
    (HERE / "scans.json").write_text("[\n" + ",\n".join(lines) + "\n]\n", encoding="utf-8")


if __name__ == "__main__":
    main()
