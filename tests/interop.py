"""Læser en fil fra Nøgleskab, tjekker den og skriver en ny med pykeepass."""
import sys
from datetime import datetime, timezone
from pykeepass import PyKeePass, create_database

src, dst, keyfile, password = sys.argv[1:]

kp = PyKeePass(src, password=password, keyfile=keyfile)
assert kp.version == (4, 1), kp.version
# kp.kdf_algorithm kender kun 4.0, så UUID'et læses direkte
kdf = kp.kdbx.header.value.dynamic_header.kdf_parameters.data.dict["$UUID"].value
assert kdf.hex() == "9e298b1956db4773b23dfc3ec6f0a1e6", kdf.hex()
e = kp.find_entries(title="Æble & <b>", first=True)
assert (e.username, e.password, e.url) == ("åse", 'p"<>&🔑', "https://eksempel.dk"), e
assert e.otp.startswith("otpauth://totp/") and "JBSWY3DPEHPK3PXP" in e.otp
# kdbxweb skiller med ", ". KeePass og KeePassXC trimmer selv, pykeepass gør ikke
assert [t.strip() for t in e.tags] == ["arbejde", "vigtig"], e.tags
assert e.group.name == "Bank"
assert e.get_custom_property("PIN") == "1234" and e.is_custom_property_protected("PIN")
assert e.attachments[0].filename == "fil.txt" and e.attachments[0].data == b"hej"
assert len(e.history) == 1 and e.history[0].password == "gammel"
assert e.expires and e.expiry_time.year == 2031

out = create_database(dst, password=password, keyfile=keyfile)
g = out.add_group(out.root_group, "Fra Python")
n = out.add_entry(g, "Ørsted", "bruger", "hemmelig", url="https://python.org", tags=["x", "y"],
                  otp="otpauth://totp/a?secret=JBSWY3DPEHPK3PXP&period=30&digits=6",
                  expiry_time=datetime(2032, 5, 6, 12, tzinfo=timezone.utc))
n.set_custom_property("Svar", "42", protect=True)
n.add_attachment(out.add_binary(b"data"), "d.bin")
out.save()
print("ok")
