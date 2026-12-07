# DustMaterialize

The signature moment: when a cheque's signature comes back from the wallet, the glossy cheque sweeps in left to right out of white dust, the way the reference prompt pill appears.

## Sequence
1. While `signTypedData` is pending, the label reads "Signing cheque i of N" with the seal-blue caret, and the cheque is a ghost (outline).
2. Signature resolves → the label becomes "Cheque i of N signed" and the sweep plays: a left-to-right mask reveals the gloss, blur drops from 6px to 0, and dust sheds from the moving edge, drifting left and fading.
3. Settle: mask and filter removed; the next cheque's ghost slides in.

## Parameters (one `CONFIG` object)
| Name | Default | Effect |
|---|---|---|
| `duration` | 900ms | Sweep length (ease-out cubic). |
| `edgeSoftness` | .08 | Width of the soft mask edge. |
| `particlesPerFrame` | 16 | Dust density at the edge. |
| `driftMin` / `driftMax` | 40 / 160 px/s | Leftward drift of each grain. |
| `sizeMin` / `sizeMax` | .8 / 2.2 px | Grain size. |
| `life` | 650ms | Grain fade time. |
| `blurStart` | 6px | Blur at the start of the sweep. |

## Rules
- Plays only on a real signature, never on page load or on cheques that were already signed.
- Input shapes output: the delay between the click and the wallet's answer is the real pause; the sweep starts the instant the signature arrives.
- Canvas: DPR capped at 2; stop the loop when particles are gone; pause when the tab is hidden.
- Reduced motion: a 200ms opacity fade, no dust, no blur.
- If the user rejects a signature, the ghost stays and the label becomes "Cancelled. Resume when ready" (neutral, not an error).
