# Mac delivery qualification 0.47-E

Local QA only. Use a fresh private staging directory, the signed test board and digest substitution described in the parent README. Stage these sources alongside board.node. Clone the trusted installed runtime into pair, record identity.json using the active FW fw_identity.py and compare against the installation. Use the existing FW scripts directory as S. Never load external content into this harness.

1. Run python3 -B fixtures.py "$S" then python3 -B bt.py "$S" once in the empty stage. These generate synthetic clips and test tones. Keep originals and production packages outside.
2. Run QA_TAG=youtube1 python3 -B native.py "$S" for each key in cases.json with suffix 1. Redirect combined output to the key name plus .log. Confirm Save only in the isolated session. Do not copy anything during the check.
3. Set FW_TRUSTED_JOURNAL to the trusted FW player-baselines.json and copy it to fw-backup/player-baselines.json before qualification. Run python3 -B serve.py "$S" accept.py with assertions enabled. Use fresh uncovered keys only. The default writes only a local trial. ACTIVATE=1 writes validated records to the active journal after the trial. Use only with approval.
4. After activation run negative.py and measure.py via the same serve.py command. Preserve reports outside served folders.
