import unittest
from unittest.mock import patch
from peer import evaluate, review, REPO


class Review(unittest.TestCase):
    def setUp(self):
        self.pr = dict(base=dict(ref="master", repo=dict(default_branch="master")), state="open", draft=False, changed_files=1,
                       labels=[dict(name="author:chatgpt")], user=dict(login="samcorcos"),
                       head=dict(sha="a"*40, repo=dict(full_name=REPO)))
        self.files = [dict(filename="crates/core/src/lib.rs")]
        self.vote = dict(user=dict(login="samcorcos"), id=1, updated_at="1",
                         body="Lawn review: gemini at " + "a"*40 +
                         "\npeer: PASS\ncoherence: PASS\nsimulation: PASS\n\nChecked individual return times and deliveries.")

    def check(self, *votes):
        return evaluate(self.pr, self.files, list(votes))

    def test_default_branch_rename(self):
        base = self.pr["base"]
        base["ref"] = "main"
        self.assertIn("against master", self.check(self.vote))
        base["repo"]["default_branch"] = "main"
        self.assertFalse(self.check(self.vote))
        base["ref"] = "master"
        self.assertIn("against main", self.check(self.vote))

    def test_cross_family(self):
        self.assertFalse(self.check(self.vote))
        self.assertTrue(self.check())
        self.pr["labels"].append(dict(name="author:gemini"))
        self.assertTrue(self.check(self.vote))

    def test_stale_and_untrusted(self):
        self.assertTrue(self.check(dict(self.vote, user=dict(login="outsider"))))
        self.pr["head"]["sha"] = "b"*40
        self.assertTrue(self.check(self.vote))

    def test_fail_and_supersede(self):
        fail = dict(self.vote, body=self.vote["body"].replace("peer: PASS", "peer: FAIL"), id=2)
        self.assertTrue(self.check(self.vote, fail))
        self.assertFalse(self.check(self.vote, fail, dict(self.vote, id=3)))

    def test_fence_and_rename(self):
        self.files[0]["previous_filename"] = ".github/workflows/ci.yml"
        self.assertIn("maintainer", self.check(self.vote))
        human = dict(self.vote, body=self.vote["body"].replace("gemini", "human")
                     .replace("peer: PASS", "maintainer: PASS"))
        self.assertTrue(self.check(human))
        self.assertFalse(self.check(self.vote, human))

    def test_draft_and_missing_roles(self):
        self.files[0]["filename"] = "crates/ai/src/lib.rs"
        self.assertIn("balance", self.check(self.vote))
        self.pr["draft"] = True
        self.assertIn("ready", self.check(self.vote))

    def run_review(self, comments, **updated):
        self.pr["base"]["sha"] = "c"*40
        responses = [self.pr, {}, self.files, comments, dict(self.pr, **updated), {}]
        with patch("peer.api", side_effect=responses) as api:
            review(8)
        writes = [call.args for call in api.call_args_list if len(call.args) == 2]
        self.assertEqual(len(writes), 2)
        for path, payload in writes:
            self.assertEqual(path, "/statuses/" + "a"*40)
            self.assertEqual(payload["context"], "peer-review")
        self.assertEqual(writes[0][1]["state"], "pending")
        return writes[1][1]["state"]

    def test_report_status_on_the_reviewed_commit(self):
        self.assertEqual(self.run_review([self.vote]), "success")
        self.assertEqual(self.run_review([]), "failure")
        self.assertEqual(self.run_review([self.vote], draft=True), "failure")

    def test_refuse_moving_head(self):
        self.assertEqual(self.run_review([self.vote], head=dict(sha="b"*40)), "failure")

    def test_no_writes_after_merge(self):
        with patch("peer.api", return_value=dict(state="closed")) as api:
            review(8)
            api.assert_called_once_with("/pulls/8")
