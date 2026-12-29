"""Negative controls for the acceptance runner. No games or application data."""
from contextlib import redirect_stderr
from io import StringIO
import json
from pathlib import Path
import sys
import tempfile
import unittest

from accept import Acceptance, BASELINE, REQUIRED, tactics, lines_matching, injected


class GateTests(unittest.TestCase):
    def test_failures_and_dependency(self):
        with tempfile.TemporaryDirectory() as temp, redirect_stderr(StringIO()):
            gate = Acceptance(Path(temp))
            command = [sys.executable,'-c']
            check = lines_matching('^PASS$',1,'ok')
            gate.check('empty','empty',command+['pass'],check)
            gate.check('exit','exit',command+['print("PASS");exit(1)'],check)
            gate.check('broken','broken',command+['print("invalid")'],tactics)
            gate.check('absent','absent',[str(Path(temp)/'missing')],check)
            gate.check('dependent','dependent',command+['print("PASS")'],check,needs=['empty'])
            gate.check('independent','independent',command+['print("PASS")'],check)
            self.assertFalse(gate.finish())
            saved = json.loads((Path(temp)/'accept.json').read_text())
            self.assertEqual(saved['counts'],{'通过':1,'失败':4,'未测':1+len(REQUIRED)})
            self.assertEqual(saved['checks']['dependent']['status'],'未测')
            self.assertFalse(gate.file('dependent').exists())
            self.assertFalse(saved['passed'])

    def test_missing_evidence_invalidates_success(self):
        with tempfile.TemporaryDirectory() as temp, redirect_stderr(StringIO()):
            gate = Acceptance(Path(temp))
            gate.check('one','one',[sys.executable,'-c','print("PASS")'],lines_matching('^PASS$',1,'ok'))
            gate.file('one').write_text('')
            self.assertFalse(gate.finish())
            self.assertEqual(gate.rows['one']['status'],'失败')

    def test_tactic_ids_not_just_totals(self):
        rows = [{'name':name,'pass':True} for name in sorted(BASELINE)]
        data = dict(results=rows,version='v7.3.0',groups=dict.fromkeys('1234567'),total=38,passed=38,regressions=[],failed=[])
        self.assertIn('38',tactics(json.dumps(data)))
        rows[0]['name'] = 'replacement'
        with self.assertRaisesRegex(ValueError,'缺题'):
            tactics(json.dumps(data))
        rows[0]['pass'] = False
        with self.assertRaisesRegex(ValueError,'新题失败'):
            tactics(json.dumps(data))

    def test_negative_control_needs_correct_cause(self):
        with self.assertRaises(ValueError):
            injected(json.dumps(dict(failed=['other'],regressions=['other'],passed=37,total=38)))
        with self.assertRaises(ValueError):
            Acceptance.stats('# pass 13\n# fail 0\n# cancelled 0\n# skipped 1\n# todo 0')


if __name__=='__main__':
    result = unittest.main(exit=False).result
    if not result.wasSuccessful() or result.skipped:
        sys.exit(1)
    print('PASS gate negative controls:',result.testsRun)
