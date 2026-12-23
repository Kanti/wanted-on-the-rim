import asyncio

from rim import gm


async def _stream(parts):
    for part in parts:
        yield part


def split(text, size=3):
    async def run():
        parts = [text[i:i + size] for i in range(0, len(text), size)]
        return [s async for s in gm.sentences(_stream(parts), {"wache 1": "n1", "varo kesh": "n2"})]
    return asyncio.run(run())


def test_speakers_and_sentences():
    text = "ERZÄHLER: Die Tür zischt auf. Rauch quillt heraus!\nWACHE 1: Halt! Wer da?\nERZÄHLER: Eins ist klar: Ihr seid entdeckt."
    for size in (1, 3, 7, 500):
        assert split(text, size) == [(None, "Die Tür zischt auf."), (None, "Rauch quillt heraus!"), ("n1", "Halt!"), ("n1", "Wer da?"),
                                     (None, "Eins ist klar: Ihr seid entdeckt.")]


def test_speaker_on_the_radio():
    text = "SELMA VANTORRE: Lieber Bax, ergib dich.\nERZÄHLER: Dann rauscht es nur noch."
    for size in (1, 3, 500):
        assert split(text, size) == [("@Selma Vantorre", "Lieber Bax, ergib dich."), (None, "Dann rauscht es nur noch.")]


def test_text_without_speaker_and_with_markup():
    assert split("Eins ist klar: Es knallt. **Kesh:** „Ergebt euch.“") [0] == (None, "Eins ist klar: Es knallt.")
    assert split("**Kesh:** Ergebt euch.\n\nIhr lacht.") == [("n2", "Ergebt euch."), ("n2", "Ihr lacht.")]


def test_first_field_of_incomplete_json():
    text = '{"bestaetigung": "Du schießt \\"cool\\" auf ihn.", "art": "pro'
    assert gm.first_field(text, "bestaetigung") == 'Du schießt "cool" auf ihn.'
    assert gm.first_field(text, "art") is None
    assert gm.parse_json('Hier:\n```json\n{"a": 1}\n```') == {"a": 1}


def test_confirmation_is_no_question():
    assert gm.statement("Du schleichst zur Theke?") == "Du schleichst zur Theke."
    assert gm.statement("Du rennst los!") == "Du rennst los!"


def test_speaker_with_a_part_of_the_name():
    names = {"vollstreckerin nadka brell": "n1", "wache 1": "n2", "wache 2": "n3", "kess varn": "s1", "bax": "s2"}
    for text, figure in {"NADKA BRELL": "n1", "Brell": "n1", "VOLLSTRECKERIN NADKA BRELL": "n1", "WACHE 2": "n3", "KAPITÄNIN KESS VARN": "s1", "**Bax**": "s2"}.items():
        assert gm.find_speaker(text, names) == (True, figure), text
    # These are other people or no names.
    assert gm.find_speaker("SELMA VANTORRE", names) == (True, "@Selma Vantorre")
    assert gm.find_speaker("BAX UND KESS VARN", names)[1] not in ("s1", "s2")
    assert gm.find_speaker("Auf dem Schild über Bax steht", names) == (False, None)
