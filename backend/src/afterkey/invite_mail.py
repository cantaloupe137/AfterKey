"""Deliver only to a confirmed, single-address DigitalWill SNS topic."""
import logging
import re
import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

SITE = "https://ztpxxvqhe8.execute-api.us-east-1.amazonaws.com/"
PERSONAL = re.compile(r"arn:aws:sns:us-east-1:667447912870:AfterKey-User-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")
log = logging.getLogger(__name__)


def matches(row, address):
    arn = row.get("TopicArn", "")
    return (PERSONAL.fullmatch(arn) and row.get("Protocol") == "email"
            and row.get("Endpoint", "").lower() == address
            and row.get("SubscriptionArn", "").startswith(arn + ":"))


def send_invite(address, vid, token):
    # A delivery error must never discard a newly created, valid invite.
    publishing = False
    try:
        sns = boto3.client("sns", config=Config(connect_timeout=2, read_timeout=3,
                                                retries={"total_max_attempts":1}))
        for page in sns.get_paginator("list_subscriptions").paginate():
            for sub in page["Subscriptions"]:
                if not matches(sub, address):
                    continue
                arn = sub["TopicArn"]
                result = sns.list_subscriptions_by_topic(TopicArn=arn)
                rows = result["Subscriptions"]
                if result.get("NextToken") or len(rows)!=1 or not matches(rows[0],address) or rows[0]["TopicArn"]!=arn:
                    continue
                link = SITE + "#invite=" + vid + "." + token
                message = ("你收到一份 DigitalWill 保管箱邀請。\n\n"
                           "請在 7 天內使用收到此信的電子郵件註冊或登入，並按「接受邀請」。\n"
                           + link + "\n\n請勿轉傳此連結。若不認識邀請者，請忽略此信。")
                publishing = True
                published = sns.publish(TopicArn=arn, Subject="DigitalWill 保管箱邀請", Message=message)
                return "sns" if published.get("MessageId") else "unknown"
        return "gmail"
    except (ClientError,BotoCoreError) as exc:
        log.warning("Invitation delivery unavailable (%s)", type(exc).__name__)
        return "unknown" if publishing else "gmail"
