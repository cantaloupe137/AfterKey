from unittest.mock import Mock, patch
from uuid import uuid4

from afterkey.actions import directory
from conftest import call, jwt_event


def test_member_identity(monkeypatch):
    monkeypatch.setenv("DIRECTORY_POOL", "demo")
    client = Mock()
    def user(login, name):
        return {"Username": login, "Enabled": True, "Attributes": [
            {"Name": "sub", "Value": login + "-id"}, {"Name": "name", "Value": name},
            {"Name": "email", "Value": "private@example.com"}]}
    client.get_paginator.return_value.paginate.return_value = [
        {"Users": [user("a", "小林"), user("b", "小林"), user("c", "bad\u202ename")]}]
    with patch("boto3.client", return_value=client):
        names = directory()
    assert {u["name"] for u in names} == {"小林 (@a)", "小林 (@b)", "c"}
    assert all(u["email"] == "" for u in names)


def test_subscription_is_private(dynamodb):
    sns = Mock()
    first, second = str(uuid4()), str(uuid4())
    sns.create_topic.side_effect = lambda Name: {"TopicArn": "arn:" + Name}
    sub = {"Protocol": "email", "SubscriptionArn": "PendingConfirmation", "Endpoint": "test@example.com"}
    sns.list_subscriptions_by_topic.side_effect = lambda TopicArn: {
        "Subscriptions": [sub] if TopicArn.endswith(first) else []}
    def read(uid):
        return call(jwt_event("GET", "/vaults/notifications", sub=uid, route_key="GET /vaults/notifications"))
    with patch("afterkey.storage.boto3.client", return_value=sns):
        assert read(None)[0] == 401
        assert read(first) == (200, {"state": "pending", "email": sub["Endpoint"]})
        sub["SubscriptionArn"] = "arn:confirmed"
        assert read(first) == (200, {"state": "active", "email": sub["Endpoint"]})
        assert read(second) == (200, {"state": "off"})
        sns.subscribe.assert_not_called()


def test_avatar_lifecycle_and_isolation(dynamodb, monkeypatch):
    import boto3
    import base64
    import zlib
    monkeypatch.setenv("FILES_BUCKET", "profile-test")
    s3 = boto3.client("s3")
    s3.create_bucket(Bucket="profile-test")
    uid, other = str(uuid4()), str(uuid4())
    path = "/vaults/profile/avatar"

    def send(who, data=None):
        method = "GET" if data is None else "POST"
        return call(jwt_event(method, path, sub=who, body=data, route_key=method + " " + path))

    assert send(None)[0] == 401
    assert send(uid) == (200, {"image": None})
    raw = bytes([18, 30, 70, 255]) * (160 * 160)
    pixels = base64.b64encode(raw).decode()
    for body in [{"pixels": "xxx"}, {"pixels": "!" * len(pixels)}, {"pixels": pixels, "userId": other}, {"remove": False}]:
        assert send(uid, body)[0] == 400
    result = send(uid, {"pixels": pixels})
    assert result[0] == 200 and send(uid) == result
    png = base64.b64decode(result[1]["image"].split(",")[1])
    assert zlib.decompress(png[41:]) == (bytes(1) + raw[:640]) * 160
    assert send(other) == (200, {"image": None})
    send(other, {"remove": True})
    assert send(uid) == result
    assert send(uid, {"remove": True}) == (200, {"image": None})
    assert send(uid) == (200, {"image": None})
