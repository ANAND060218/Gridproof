# gridproof Synthetic Benchmark Results

Measured across **30 synthetic RFI verification cases** in `src/__tests__/rfiBenchmark.test.js`.

- **Overall Pass Rate:** 30 / 30 (100.0%)
- **Hallucinated / Near-Miss Citations Accepted:** 0

| Category | Passed | Total | Rate |
|---|---:|---:|---:|
| Citation Verification | 8 | 8 | 100.0% |
| Precedence Engine | 6 | 6 | 100.0% |
| Discrepancy & Units | 6 | 6 | 100.0% |
| Missing-Info Gate | 5 | 5 | 100.0% |
| PDF & Security | 5 | 5 | 100.0% |

## Cases Covered
1. [PASS] **Citation Verification:** Accepts exact 225 mm token
2. [PASS] **Citation Verification:** Rejects near-miss 25 mm against 225 mm
3. [PASS] **Citation Verification:** Rejects near-miss 5 MPa against 35 MPa
4. [PASS] **Citation Verification:** Does not misparse "3 in the" as 3 inches
5. [PASS] **Citation Verification:** Accepts thousands separator 1,200 mm
6. [PASS] **Citation Verification:** Rejects 1.2 mm against 1,200 mm
7. [PASS] **Citation Verification:** Rejects uncited sentence with measurement
8. [PASS] **Citation Verification:** Verifies multi-sentence multi-source draft
9. [PASS] **Precedence Engine:** Approved Change Order beats Addendum, Spec, Drawing
10. [PASS] **Precedence Engine:** Addendum beats Spec and Drawing
11. [PASS] **Precedence Engine:** Specification Section beats Drawing Note
12. [PASS] **Precedence Engine:** Detects tie between two Specification Sections
13. [PASS] **Precedence Engine:** Respects custom configured precedence order
14. [PASS] **Precedence Engine:** Single source has zero overridden sources
15. [PASS] **Discrepancy & Units:** Detects 200 mm vs 225 mm conflict
16. [PASS] **Discrepancy & Units:** Treats 25.4 mm == 1 inch as equivalent (not conflict)
17. [PASS] **Discrepancy & Units:** Treats 1 ft == 304.8 mm as equivalent
18. [PASS] **Discrepancy & Units:** Converts psi vs MPa pressure discrepancy
19. [PASS] **Discrepancy & Units:** Identical values produce no discrepancy
20. [PASS] **Discrepancy & Units:** Ignores bare "in" preposition in discrepancy check
21. [PASS] **Missing-Info Gate:** Flags missing Grid/Location when omitted
22. [PASS] **Missing-Info Gate:** Flags missing Drawing Sheet when omitted
23. [PASS] **Missing-Info Gate:** Does not treat "room to 5" as a valid location
24. [PASS] **Missing-Info Gate:** Classifies firestop RFI and passes gate
25. [PASS] **Missing-Info Gate:** Classifies mechanical RFI and passes gate
26. [PASS] **PDF & Security:** Extracts vector PDF text & dimensions
27. [PASS] **PDF & Security:** Decompresses FlateDecode PDF stream
28. [PASS] **PDF & Security:** Flags scanned/image PDF as unparsed (never guesses)
29. [PASS] **PDF & Security:** Redacts restricted Confluence excerpts for unauthorized user
30. [PASS] **PDF & Security:** Preserves Confluence excerpts for authorized user
