"""Create a local CA certificate and HTTPS credentials for one ESP32."""

import argparse
import ipaddress
from datetime import datetime, timedelta, timezone
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID


def certificate(subject, issuer, public_key, now, days):
    return (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer)
        .public_key(public_key)
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(minutes=5))
        .not_valid_after(now + timedelta(days=days))
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("address", type=ipaddress.ip_address, help="ESP32 LAN IP address")
    address = parser.parse_args().address
    directory = Path(__file__).resolve().parents[1] / "main" / "tls"
    if directory.exists():
        parser.error(f"{directory} already exists. Move it aside to rotate the credentials.")

    now = datetime.now(timezone.utc)
    ca_name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, f"ESP32 dashboard CA ({address})")])
    ca_key = ec.generate_private_key(ec.SECP256R1())
    ca_cert = (
        certificate(ca_name, ca_name, ca_key.public_key(), now, 3650)
        .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(ca_key.public_key()), critical=False)
        .add_extension(
            x509.KeyUsage(
                digital_signature=False, content_commitment=False,
                key_encipherment=False, data_encipherment=False, key_agreement=False,
                key_cert_sign=True, crl_sign=True, encipher_only=False, decipher_only=False,
            ),
            critical=True,
        )
        .sign(ca_key, hashes.SHA256())
    )

    server_name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, str(address))])
    server_key = ec.generate_private_key(ec.SECP256R1())
    server_cert = (
        certificate(server_name, ca_name, server_key.public_key(), now, 365)
        .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
        .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_key.public_key()), critical=False)
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(server_key.public_key()), critical=False)
        .add_extension(x509.SubjectAlternativeName([x509.IPAddress(address)]), critical=False)
        .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
        .sign(ca_key, hashes.SHA256())
    )

    directory.mkdir(mode=0o700)
    (directory / "dashboard-ca.cer").write_bytes(ca_cert.public_bytes(serialization.Encoding.DER))
    (directory / "server-cert.pem").write_bytes(server_cert.public_bytes(serialization.Encoding.PEM))
    with (directory / "server-key.pem").open("xb") as output:
        output.write(
            server_key.private_bytes(
                serialization.Encoding.PEM,
                serialization.PrivateFormat.PKCS8,
                serialization.NoEncryption(),
            )
        )
    print(f"Created HTTPS files in {directory}. Trust dashboard-ca.cer on your client.")


if __name__ == "__main__":
    main()
