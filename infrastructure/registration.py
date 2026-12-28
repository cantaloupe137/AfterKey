"""Enable self-service registration on the classroom pool, preserving other settings."""
import boto3


def enable(cog, pool):
    before = cog.describe_user_pool(UserPoolId=pool)["UserPool"]
    if before["Name"] != "AfterKey-Users":
        raise RuntimeError("Unexpected user pool")
    allowed = cog.meta.service_model.operation_model("UpdateUserPool").input_shape.members
    config = {k: v for k,v in before.items() if k in allowed}
    admin = dict(before["AdminCreateUserConfig"], AllowAdminCreateUserOnly=False)
    if before["Policies"]["PasswordPolicy"].get("TemporaryPasswordValidityDays"):
        admin.pop("UnusedAccountValidityDays", None)
    config.update(UserPoolId=pool, AdminCreateUserConfig=admin,
                  AutoVerifiedAttributes=sorted(set(before.get("AutoVerifiedAttributes", [])) | {"email"}),
                  UserAttributeUpdateSettings={"AttributesRequireVerificationBeforeUpdate":
                    sorted(set(before.get("UserAttributeUpdateSettings", {}).get("AttributesRequireVerificationBeforeUpdate", [])) | {"email"})})
    if not any(r["Name"]=="verified_email" for r in before.get("AccountRecoverySetting",{}).get("RecoveryMechanisms",[])):
        config["AccountRecoverySetting"]={"RecoveryMechanisms":[{"Name":"verified_email","Priority":1}]}
    if "VerificationMessageTemplate" in config:
        for key in ["EmailVerificationSubject","EmailVerificationMessage","SmsVerificationMessage"]:
            config.pop(key,None)
    cog.update_user_pool(**config)
    after = cog.describe_user_pool(UserPoolId=pool)["UserPool"]
    assert not after["AdminCreateUserConfig"]["AllowAdminCreateUserOnly"]
    assert "email" in after["AutoVerifiedAttributes"]
    for key in ["Policies","LambdaConfig","MfaConfiguration","EmailConfiguration"]:
        assert after.get(key)==before.get(key), key
    print("Registration enabled, email verification required by web registration")


if __name__ == "__main__":
    import sys
    if len(sys.argv)!=2:
        raise SystemExit("Usage: python infrastructure/registration.py USER_POOL_ID")
    enable(boto3.client("cognito-idp",region_name="us-east-1"),sys.argv[1])
