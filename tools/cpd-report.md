# Compound data

Melting points, boiling points and densities of the 982 compounds the game makes from pairs of elements.

Made by `tools/gen_cpd.py` from the open [`chemicals`](https://github.com/CalebBell/chemicals) library, which gathers the CRC Handbook of Chemistry and Physics inorganic table and other published collections.

## Coverage

- Compounds with a real melting point: 389
- with a real boiling point: 216 (17 of them go straight from solid to gas)
- with a real density: 324
- with no data at all (estimated): 587, mostly compounds of radioactive or rare elements

## How good the estimate is

Checked on measured compounds the models were not trained on (five-fold cross-check), against the old rule of thumb on the same compounds. Typical (median) error, then the error nine in ten compounds come within:

| | old rule | new estimate |
|---|---|---|
| Melting point (372 compounds) | 264 °C, 90%: 900 | 103 °C, 90%: 457 |
| Boiling point (199 compounds) | 243 °C, 90%: 1.48e+03 | 110 °C, 90%: 674 |
| Density (311 compounds) | 1.03 g/cm³, 90%: 2.4 | 0.329 g/cm³, 90%: 0.986 |

## Biggest changes

| Compound | melting point, old → new | boiling point, old → new | from |
|---|---|---|---|
| Re2O7 rhenium heptoxide | 2900 → 327 °C | 4700 → 360 °C | handbook |
| ReF7 heptafluororhenium | 2040 → 48 °C | 3840 → 74 °C | handbook |
| Re2Se7  | 2900 → 901 °C | 4700 → 1001 °C | estimate |
| Re2S7  | 2900 → 902 °C | 4700 → 1002 °C | estimate |
| Re2Te7  | 2900 → 918 °C | 4700 → 1018 °C | estimate |
| Re3P7  | 2900 → 947 °C | 4700 → 1047 °C | estimate |
| Tc2Se7  | 2900 → 996 °C | 4700 → 1096 °C | estimate |
| Tc2S7  | 2900 → 1002 °C | 4700 → 1102 °C | estimate |
| Tc2Te7  | 2900 → 1011 °C | 4700 → 1111 °C | estimate |
| Tc2O7  | 2900 → 1018 °C | 4700 → 1118 °C | estimate |
| MoO3 molybdenum trioxide | 2900 → 802 °C | 4500 → 1155 °C | handbook |
| Tc3P7  | 2900 → 1040 °C | 4700 → 1140 °C | estimate |
| MoS3  | 2900 → 1010 °C | 4500 → 1110 °C | estimate |
| MoSe3  | 2900 → 1013 °C | 4500 → 1113 °C | estimate |
| WS3  | 2900 → 1012 °C | 4500 → 1143 °C | estimate |
| Re3N7  | 2900 → 1129 °C | 4700 → 1229 °C | estimate |
| TcF7  | 2040 → 292 °C | 3840 → 392 °C | estimate |
| MoF6 molybdenum hexafluoride | 1788 → 18 °C | 3388 → 34 °C | handbook |
| WF6 tungsten hexafluoride | 1764 → 2 °C | 3364 → 17 °C | handbook |
| Sn3P4  | 2900 → 813 °C | 4100 → 1190 °C | estimate |
| Tc3N7  | 2900 → 1284 °C | 4700 → 1384 °C | estimate |
| ReAt7  | 1826 → 240 °C | 3626 → 340 °C | estimate |
| Bi4C3  | 2900 → 686 °C | 3900 → 1333 °C | estimate |
| Ir3N4  | 2900 → 1061 °C | 4100 → 1161 °C | estimate |
| Np3P4  | 2900 → 971 °C | 4100 → 1262 °C | estimate |
| Os3N4  | 2900 → 1072 °C | 4100 → 1187 °C | estimate |
| MoN2  | 2900 → 1285 °C | 4500 → 1385 °C | estimate |
| TcAt7  | 1826 → 347 °C | 3626 → 447 °C | estimate |
| V3P5  | 2900 → 1223 °C | 4300 → 1323 °C | estimate |
| Nb3P5  | 2900 → 1243 °C | 4300 → 1343 °C | estimate |
| Ta3P5  | 2900 → 1265 °C | 4300 → 1365 °C | estimate |
| Ru3N4  | 2900 → 1138 °C | 4100 → 1294 °C | estimate |
| Sn3N4  | 2900 → 986 °C | 4100 → 1527 °C | estimate |
| WN2  | 2900 → 1258 °C | 4500 → 1676 °C | estimate |
| TaF5 tantalum pentafluoride | 1648 → 97 °C | 3048 → 230 °C | handbook |
| NbF5 niobium pentafluoride | 1636 → 80 °C | 3036 → 234 °C | handbook |
| Pa3P5  | 2900 → 1376 °C | 4300 → 1476 °C | estimate |
| V2O5 vanadium pentoxide | 2667 → 681 °C | 4067 → 1750 °C | handbook |
| WO3 tungsten trioxide | 2900 → 1473 °C | 4500 → 1700 °C | handbook |
| Pu3P4  | 2900 → 967 °C | 4100 → 1883 °C | estimate |
