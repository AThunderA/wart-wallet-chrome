set -eu
cd ../Android-0.14
source env.sh
mkdir -p build/live
javac --release 11 -cp "$CP:tools/json.jar" -d build/live src/Core.java test/Parity.java
classpath="$PWD/build/live:$PWD/tools/bc.jar:$PWD/tools/crypto.jar:$PWD/tools/utils.jar"
cd ../WartChrome-0.2
python tests/parity.py "$classpath"
fixture=$(mktemp -d)
trap 'rm -f "$fixture/receive.gif"; rmdir "$fixture"' EXIT
node --input-type=module - "$fixture/receive.gif" <<'NODE'
import fs from 'node:fs'
import qr from './src/qrcode-generator.cjs'
const code=qr(0,'M')
code.addData('e3b5f8a07ad76d5564b14059ddd37c71eb4ac08fb52e1271')
code.make()
fs.writeFileSync(process.argv[2],Buffer.from(code.createDataURL(6,24).split(',')[1],'base64'))
NODE
cd ../Android-0.14
javac --release 11 -cp "build/live:$CP" -d build/live src/Scan.java test/Frames.java test/MacQR.java
java -Djava.awt.headless=true -cp "build/live:$CP" community.wart.beta.MacQR "$fixture/receive.gif"
