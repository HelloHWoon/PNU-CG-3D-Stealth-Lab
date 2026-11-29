# [MINE] 연구원 대사 음성 만들기 (11/29, 설계 기록 193번) — 오픈소스 TTS Kokoro-82M (Apache-2.0, hexgrad) ONNX판(kokoro-onnx, MIT)
#  사용: python3 tools/voice/make_voice.py <모델 폴더(kokoro-v1.0.onnx, voices-v1.0.bin)> [ID ...]
#  대사 = src/dialogue/lines.js (node로 읽음) → src/audio/voice/<id 소문자>.ogg
#  화자 A(책임연구원) = am_michael 0.95배 / B(연구원) = af_heart 1.05배. 앞뒤 무음 자르기 → 음량 맞춤(EBU R128 −18 LUFS) → Ogg Vorbis 모노
#  무전 느낌(대역 제한·잡음·삑 소리)은 파일에 굽지 않고 게임에서 Web Audio로 (audio/sound.js voice) — 원본 음성은 깨끗하게 남김
import json, subprocess, sys, os, tempfile
import soundfile as sf
from kokoro_onnx import Kokoro

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
VOICE = {'A': ('am_michael', 0.95), 'B': ('af_heart', 1.05)}

def main():
    model = sys.argv[1]; only = set(sys.argv[2:])
    lines = json.loads(subprocess.check_output(['node', '-e', "import('./src/dialogue/lines.js').then(m=>process.stdout.write(JSON.stringify(m.LINES)))"], cwd=ROOT))
    k = Kokoro(os.path.join(model, 'kokoro-v1.0.onnx'), os.path.join(model, 'voices-v1.0.bin'))
    out = os.path.join(ROOT, 'src', 'audio', 'voice'); os.makedirs(out, exist_ok=True)
    for id_, L in lines.items():
        if only and id_ not in only: continue
        v, speed = VOICE[L['who']]
        s, sr = k.create(L.get('say') or L['en'], voice=v, speed=speed, lang='en-us')
        with tempfile.TemporaryDirectory() as td:
            wav = os.path.join(td, 'a.wav'); sf.write(wav, s, sr)
            dst = os.path.join(out, id_.lower() + '.ogg')
            af = ('silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.03,areverse,'
                  'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.08,areverse,'
                  'loudnorm=I=-18:TP=-2:LRA=7,aresample=24000')
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', af, '-ac', '1', '-c:a', 'libvorbis', '-q:a', '4', dst], check=True)
        print(id_, v, f'{len(s)/sr:.2f}s', L['en'])

main()
