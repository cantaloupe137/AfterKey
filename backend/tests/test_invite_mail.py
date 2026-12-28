from unittest.mock import patch
from botocore.exceptions import ClientError
from conftest import call, jwt_event, sample_input, OWNER
from afterkey.invite_mail import send_invite

address = "first+invitation@example.com"
arn = "arn:aws:sns:us-east-1:667447912870:AfterKey-User-12345678-aaaa-bbbb-cccc-123456789abc"
row = dict(TopicArn=arn, SubscriptionArn=arn+":confirmed", Protocol="email", Endpoint=address)


def test_personal_subscription_only():
    with patch("afterkey.invite_mail.boto3.client") as client:
        sns=client.return_value
        pages=sns.get_paginator.return_value.paginate
        pages.return_value=[{"Subscriptions":[dict(row,SubscriptionArn="PendingConfirmation"),
            dict(row,Endpoint="other@example.com"),dict(row,TopicArn=arn+"extra")]}]
        assert send_invite(address,"vault","secret")=="gmail"
        sns.publish.assert_not_called()
        pages.return_value=[{"Subscriptions":[]},{"Subscriptions":[row]}]
        sns.list_subscriptions_by_topic.return_value={"Subscriptions":[row,dict(row,Endpoint="extra@example.com")]}
        assert send_invite(address,"vault","secret")=="gmail"
        sns.publish.assert_not_called()
        sns.list_subscriptions_by_topic.return_value={"Subscriptions":[row]}
        sns.publish.return_value={"MessageId":"id"}
        assert send_invite(address,"vault","secret")=="sns"
        sns.publish.assert_called_once()
        assert sns.publish.call_args.kwargs["TopicArn"]==arn
        assert "/#invite=vault.secret" in sns.publish.call_args.kwargs["Message"]
        sns.publish.side_effect=ClientError({"Error":{"Code":"AccessDenied"}},"Publish")
        assert send_invite(address,"vault","secret")=="unknown"


def test_only_send_after_creation(dynamodb):
    _,v=call(jwt_event("POST","/vaults",sub=OWNER,body=sample_input(seal=False)))
    vid=v["vaultId"]
    def post():
        return call(jwt_event("POST","/vaults/"+vid+"/invite",sub=OWNER,
            body=dict(action="create",sendEmail=True,email=address),
            route_key="POST /vaults/{id}/invite",path_params={"id":vid}))
    with patch("afterkey.invitations.send_invite",return_value="sns") as mail:
        assert post()==(200,{"delivery":"sns"})
        assert post()[0]==409
        mail.assert_called_once()
        assert mail.call_args.args[:2]==(address,vid)
