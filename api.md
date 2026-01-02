# SAFU Agent API – Solana + Near MPC

This document focuses on the Solana headless flow powered by Near Chain Signatures (NCS). Legacy Stellar behaviour still exists, but the new API guidance assumes:

- Your wallet address has an API key with `storageType: "near_vault"` and a Near vault ID.
- Auto-approval is enabled for the address so that NCS can sign/broadcast automatically.
- You are targeting Solana devnet/testnet/mainnet (the request `network` should include `solana`).

## 1. Authenticate via Challenge/Response

API keys are now **three-part**: `id-secret-passphrase` (shown in the UI as `id: ... secret: ... passphrase: ...`). Keep all three parts safe. At session start the agent should offer two security modes:
- **Standard**: user supplies all three parts once; the agent manages subsequent auth steps.
- **Higher security**: user only provides the minimum required at each step (id for challenge, secret fragments for response, passphrase at approval).

Only the **secret** is used for the challenge, the **passphrase** is used later when approving (server signing).

```bash
# 1) Request challenge (note trailing slash)
curl -s -X POST http://<wallet-app>/api/agent/auth/challenge/ \
  -H "Content-Type: application/json" \
  -d '{"publicId": "your-id-part"}'

# Response:
# { "challengeId": "uuid", "positions": [1, 5, 8, 14], "expiresAt": "..." }

# 2) Respond with characters from your API key at the given positions
curl -s -X POST http://<wallet-app>/api/agent/auth/response/ \
  -H "Content-Type: application/json" \
  -d '{
    "challengeId": "uuid",
    "keyFragments": ["s","c","r","t"]
  }'

# Response:
# {
#   "sessionToken": "jwt-token",
#   "expiresAt": "...",
#   "publicKey": "7WSxcdS4UDWEZyci4zWSVa3wytAZv9N55eJBTfEc3qtz"
# }
```

Notes:
- Endpoints require trailing slashes.
- Positions are 1-based (position `1` is the first character of the **secret** segment).
- You will be asked for 4 characters.
- Provide only the **secret** characters for the requested positions; do not send the id or passphrase segments.
- Session tokens expire after 1 hour; repeat the challenge when needed.

---

## 2. Submit a Solana Transfer

With an active session token and auto-approval enabled, POST a Solana payload. Only two fields are required inside `details`: the `destination` Solana address and the `amount` in SOL.

```bash
curl -X POST http://<wallet-app>/api/agent/transaction/submit/ \
  -H "Content-Type: application/json" \
  -d '{
    "sessionToken": "'$SESSION_TOKEN'",
    "transactionType": "send",
    "details": {
      "destination": "7WSxcdS4UDWEZyci4zWSVa3wytAZv9N55eJBTfEc3qtz",
      "amount": "0.005",
      "memo": "Near MPC smoke test"
    },
    "description": "Send 0.005 SOL via API",
    "network": "solana-devnet",
    "passphrase": "your-passphrase" // Optional: enables 1-click user approval
  }'
```

**Payload validation**

| Field         | Notes                                                                 |
|---------------|-----------------------------------------------------------------------|
| `destination` | Base58 Solana address (SystemProgram transfer)                        |
| `amount`      | String or number; converted to lamports (max 9 decimal places)        |
| `memo`        | Optional free text                                                    |
| `network`     | Use `solana-devnet` (default), `solana-testnet`, or `solana-mainnet-beta` |

If auto-approval is on and the Near vault is healthy, the response will look like:

```json
{
  "transactionId": "3d96c4c4-92d0-4ac5-8f4d-e8a87bb76417",
  "status": "approved",
  "message": "Auto-approved, transmitting to network...",
  "expiresAt": "2025-11-15T14:27:13.432Z"
}
```

### User Approval & Passphrase Handling
 
The **passphrase** (3rd part of the API key) is required to forcefully decrypt the server-side signing key.
 
- **Option A (Agent-Provided):** You can include the `passphrase` field in the transaction payload.
  - **Result:** The transaction is queued with the passphrase securely attached. The user only needs to click "Approve" (1-click) without re-entering the passphrase.
- **Option B (User-Provided):** Omit the `passphrase` field.
  - **Result:** The transaction is queued. When the user clicks "Approve", a modal will appear asking them to enter their passphrase manually.
 
Use Option A if you have the passphrase and want to streamline the user's workflow. Use Option B for higher security or if the user withheld the passphrase.
 
If auto-approval is off the status will be `pending_approval` and the wallet UI must approve manually.

---

## 3. Poll Transaction Status

Use the session token in the `Authorization` header:

```bash
curl -s -X GET http://<wallet-app>/api/agent/transaction/<transactionId>/status/ \
  -H "Authorization: Bearer '$SESSION_TOKEN'"
```

Example response once Solana confirms:

```json
{
  "transactionId": "3d96c4c4-92d0-4ac5-8f4d-e8a87bb76417",
  "status": "transmitted",
  "network": "solana-devnet",
  "networkTxHash": "3pbc...u3zMNhz4aXCXQW78FDUWtFQkAE2LXYzLgL9Bs",
  "transmittedAt": "2025-11-15T14:26:45.913Z",
  "responseData": {
    "type": "near_signature",
    "chainType": "solana",
    "signature": "BASE64_SIGNATURE_FROM_NCS"
  }
}
```

`responseData.signature` captures the Near MPC signature so you can verify or replay independently if needed.

**Status meanings**

- `pending_approval`: waiting for a human in the wallet UI.
- `approved`: user approved (manual flow) or auto-approval kicked in.
- `signing`: Near Chain Signatures is producing the signature.
- `transmitting`: Raw Solana transaction submitted to the RPC endpoint.
- `transmitted`: RPC confirmed the transaction (see `networkTxHash`).
- `failed`: Signing or submission failed; check `error` in the status payload.

---

## 4. Putting It All Together (Curl Example)

```bash
API_HOST=http://localhost:3003
KEY_ID="your-api-key"

# Authenticate
CHALLENGE=$(curl -s -X POST $API_HOST/api/agent/auth/challenge/ \
  -H "Content-Type: application/json" \
  -d '{"keyId": "'$KEY_ID'"}')
CHALLENGE_ID=$(echo "$CHALLENGE" | jq -r '.challengeId')
POSITIONS=$(echo "$CHALLENGE" | jq -r '.positions[]')

# Extract characters locally (manual step) and respond:
RESPONSE=$(curl -s -X POST $API_HOST/api/agent/auth/response/ \
  -H "Content-Type: application/json" \
  -d '{
    "challengeId": "'$CHALLENGE_ID'",
    "keyFragments": ["3","Y","A","H","q"]
  }')
SESSION_TOKEN=$(echo "$RESPONSE" | jq -r '.sessionToken')

# Submit Solana transfer
SUBMIT=$(curl -s -X POST $API_HOST/api/agent/transaction/submit/ \
  -H "Content-Type: application/json" \
  -d '{
    "sessionToken": "'$SESSION_TOKEN'",
    "transactionType": "send",
    "details": { "destination": "recipient", "amount": "0.002" },
    "description": "API smoke test",
    "network": "solana-devnet"
  }')
TX_ID=$(echo "$SUBMIT" | jq -r '.transactionId')

# Poll status
curl -s -X GET $API_HOST/api/agent/transaction/$TX_ID/status/ \
  -H "Authorization: Bearer '$SESSION_TOKEN'"
```

---

## 5. Troubleshooting

| Issue | Cause | Fix |
|-------|-------|-----|
| `Missing or invalid transactionType` | Only `send`, `sign`, `swap` supported | Use `"send"` for Solana transfers |
| `Missing destination or amount` | Payload omitted fields | Provide both fields in `details` |
| `Auto-approval disabled` | Status stays `pending_approval` | Enable auto approval in wallet or approve manually |
| Solana RPC errors | Insufficient funds or invalid address | Check lamport balance, ensure base58 destination |
| `authorization` errors | Session token expired | Re-run challenge/response |

**Endpoint notes**
- Always include trailing slashes (`/api/agent/.../`).
- Use Solana network IDs: `solana-devnet` (default), `solana-testnet`, `solana-mainnet-beta`.
- `responseData.signature` is Base64; convert to hex if you need to verify externally.

---

## Legacy Stellar Flow (Optional)

If you still rely on client-side Stellar signing, the old flow remains:

1. Submit transaction with `network: "testnet"` and `details.asset`/`create_account` fields.
2. Status remains `pending_approval` until the wallet UI signs via WASM.
3. `responseData` is empty; check the wallet UI logs for transaction hashes.

However, new development should target the Solana + Near MPC flow described above.
