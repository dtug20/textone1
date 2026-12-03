# Rà soát thử nghiệm nhấn nhá và clone giọng ngày 02/12/2026

Phạm vi gồm các thử nghiệm dẫn tới bản cảm xúc toàn câu hôm nay, các bản đối chiếu đã tạo trước đó và đường tạo giọng trên web TextOne. Kiểm tra trên nhánh `feat/web-prosody-emphasis`. Các phản hồi nghe hiện có đến từ một người nghe đã biết nhãn của clip.

## Kết quả kiểm tra lại

| Cách thử | Bằng chứng từ dự án | Kinh nghiệm |
|---|---|---|
| Viterbox tạo và ghép riêng cụm | Người nghe thấy bản thường và bản tăng biểu cảm của cụm khá giống nhau, còn bản tạo nguyên câu truyền cảm hơn. | Mỗi đoạn được sinh với ngữ cảnh ngắn hơn. Nhịp và cách xuống giọng ở chỗ nối có thể đổi dù cùng mẫu giọng. |
| Kéo chậm và tăng âm lượng vùng chọn | Người nghe báo bản kéo chậm bị vỡ tiếng. Kiểm tra PCM của clip đó không thấy cắt đỉnh. Bản chỉ tăng 1,5 dB được nghe ổn hơn. | Giữ tăng âm lượng làm đối chứng. Nguyên nhân tiếng vỡ chưa được xác định. |
| Thêm dấu phẩy hoặc thẻ văn bản | Người nghe nhận thấy phần sau dấu phẩy rõ hơn. Viterbox và VieNeu cho hiệu ứng khác nhau giữa câu và giọng. Cả hai từng đọc thẻ `[vui vẻ]` thành lời. | Dấu câu có thể đồng thời đổi khoảng nghỉ, nhịp và cách hiểu câu. Cần kiểm tra thẻ theo từng model. |
| IndexTTS2 tiếng Việt tạo nguyên câu | Mức happy 0,65 chưa tạo khác biệt rõ trong lần nghe đầu. Người nghe chọn phương án tạo nguyên câu ở lần sau và nghe happy 1,0 vui, truyền cảm hơn trên giọng mẫu thứ hai. | Đây là ứng viên cho cảm xúc toàn câu tiếng Việt. Cần kiểm tra độ rõ lời, độ giống giọng và mức cảm xúc trên nhiều câu, giọng và seed. |
| IndexTTS2 tách cụm rồi ghép | Câu thứ nhất dài 3,773 giây ở bản thường nguyên câu, 5,588 giây ở bản ghép thường và 6,145 giây ở bản ghép có cảm xúc. | Chia câu đã làm nhịp đổi ngay ở bản ghép thường. Nếu thử ghép lại, cần đối chứng với ghép trung tính và đánh giá chỗ nối. |

Đối chiếu báo cáo với 16 tệp WAV mono PCM 16 bit từ ba đợt IndexTTS2. Thời lượng đọc từ WAV khớp manifest trong sai số làm tròn dưới 1 ms. Ở hai câu của giọng thứ hai, mức RMS toàn clip của happy 1,0 cao hơn bản thường lần lượt khoảng 0,72 và 1,85 dB. Với cùng câu “Bạn vừa đưa ra một ý tưởng rất hay” trên giọng thứ nhất, happy 0,65 thấp hơn bản thường khoảng 0,60 dB. Mức RMS này tính cả khoảng lặng và chỉ giúp nhận diện khác biệt âm lượng có thể ảnh hưởng khi nghe. Cặp thử tiếp theo cần cân bằng độ lớn giữa các clip để kiểm tra xem người nghe còn chọn bản vui rõ ràng đến đâu.

Whisper-small lỗi tính mốc từng từ trên bốn clip của giọng thứ hai. Bản chép dự phòng nghe “Cuốn” thành “Quấn” ở một clip. Chưa có xác nhận nghe thủ công cho lỗi chữ này và chưa có mốc đủ tin cậy để đo cao độ riêng cụm ở đợt đó. Các trị số F0 ở hai đợt trước dựa trên các mốc ước lượng.

RTX 3050 6 GiB tải model khoảng 20–22 giây, tạo câu đầu khoảng 16–21 giây sau khi tải, có xử lý mẫu giọng, và tạo các câu nguyên tiếp theo khoảng 7–9 giây khi đã có biểu diễn giọng. PyTorch báo mức cấp phát đỉnh 5.183 MiB. Kết quả áp dụng cho phép thử tuần tự với bộ mã hóa mẫu giọng chạy trên CPU. Script giải phóng bộ mã hóa sau lượt đầu và dùng lại cùng mẫu giọng, nên quy trình đổi giọng trong một dịch vụ lâu dài chưa được kiểm tra.

Nguồn nội bộ tại [thử nghiệm Viterbox](prosody-emphasis-local-2026-12-01.md), [thử nghiệm Viterbox và VieNeu](prosody-native-controls-2026-12-01.md) và [thử nghiệm IndexTTS2](indextts2-vietnamese-local-2026-12-01.md).

## Mã web và các điểm cần xử lý

- Router chuyển dấu phẩy thành một phần của prompt Viterbox, hoặc chuyển WAV sang dịch vụ tăng âm lượng sau khi tạo. Mã lưu văn bản gốc và thông tin chỉnh trong `prosodySpec`. IndexTTS2 hiện chạy qua script local. [Router web](../../src/trpc/routers/generations.ts#L55)
- Bộ chỉnh WAV tìm một chuỗi tiếng khớp đúng một lần trong kết quả Whisper. Vì router đã biết vị trí ký tự người dùng bôi đen, cơ chế này đang bỏ phí thông tin hữu ích và từ chối cụm lặp. Tôi cũng tái hiện trường hợp giả lập “rat la hay” trong đó “la” thiếu mốc kết thúc. Bộ dò bỏ qua “la” rồi chấp nhận nhầm vùng 0,1–0,6 giây cho “rat hay”. Cần đo tỷ lệ vùng sai, giữ vị trí chuỗi gốc và xử lý điểm căn chỉnh thiếu trước khi dùng thuật toán để sửa cao độ hay chèn nghỉ. [Bộ dò mốc](../../services/prosody/emphasis_service.py#L70)
- `npm run check` qua lint, 136 bài test Node và kiểm tra kiểu. Bốn bài Python của dịch vụ prosody đều qua. Bản demo thử trực tiếp với mẫu WAV và Whisper thật trả được WAV đã chỉnh, định vị 2,06–3,06 giây. Các bài này kiểm tra mã và một đường xử lý cục bộ. Tích hợp với DB, xác thực, R2, giọng thật của web và backend TTS triển khai vẫn cần xác minh.

## Tài liệu gốc và bài học áp dụng

| Hệ thống | Tài liệu mô tả | Áp dụng cho TextOne |
|---|---|---|
| MiniMax | API công bố `voice_setting.emotion` ở cấp cấu hình giọng của request và dấu nghỉ `<#x#>` ở vị trí trong văn bản. Giao diện bôi đen trong ảnh cho thấy cách chọn vùng. Tài liệu API được kiểm tra chưa giải thích cơ chế phía dưới của thẻ cảm xúc theo cụm trên giao diện đó. | Học thao tác bôi đen và chọn khoảng nghỉ nhanh. Mỗi engine phải tự xác định những điều khiển nó hỗ trợ và độ chính xác đạt được. [MiniMax OpenAPI](https://platform.minimax.io/docs/api-reference/speech-t2a-http.md) |
| ElevenLabs | v3/v4 nhận thẻ chỉ dẫn cách đọc và phản hồi với dấu câu. Tài liệu khuyên thử thẻ trên từng giọng. | Thẻ trong văn bản phù hợp khi model đã học cách hiểu thẻ. Kiểm tra cả vị trí bắt đầu và mức ảnh hưởng sang cụm bên cạnh. [ElevenLabs Best Practices](https://elevenlabs.io/docs/overview/capabilities/text-to-speech/best-practices) |
| Azure Speech | SSML có điều khiển độ nghỉ và ngữ điệu. Tài liệu liệt kê hỗ trợ tinh chỉnh nhấn từ cho một nhóm giọng tiếng Anh Mỹ. | Giao diện nên bật điều khiển theo khả năng đã kiểm tra của giọng, model và ngôn ngữ. [Azure SSML](https://learn.microsoft.com/en-us/azure/cognitive-services/speech-service/speech-synthesis-markup-voice) |
| IndexTTS2 | Bài báo mô tả tách đặc trưng người nói và cảm xúc. Mã suy luận thử tại TextOne nhận một vector cảm xúc cho lượt tạo, và sử dụng điều kiện đó cho các phân đoạn nội bộ. | Giữ model làm ứng viên cảm xúc toàn câu. Model card tiếng Việt ghi Apache 2.0, trong khi checkpoint gốc kèm giấy phép riêng của Bilibili. Xác minh điều khoản của bản phụ thuộc và mẫu giọng trước khi phân phối hoặc vận hành công khai. [Bài báo](https://arxiv.org/abs/2506.21619), [checkpoint tiếng Việt](https://huggingface.co/dinhthuan/index-tts-2-vietnamese), [giấy phép checkpoint gốc](https://huggingface.co/IndexTeam/IndexTTS-2/blob/main/LICENSE.txt) |
| VoxCPM2 | Model card công bố hỗ trợ tiếng Việt, clone với chỉ dẫn phong cách và khoảng 8 GB VRAM. Ví dụ chính thức áp phong cách cho câu bằng tiền tố. | Ứng viên so sánh chất lượng toàn câu khi có máy phù hợp. Muốn dùng cho cụm cần phép thử xác nhận mức tác động cục bộ. [VoxCPM2 model card](https://huggingface.co/openbmb/VoxCPM2) |

**Model quyết định mức điều khiển khi sinh.** Nếu engine chỉ nhận một vector cảm xúc, giao diện chọn vị trí ký tự chưa đủ để model hiểu cần nhấn đúng cụm. **Thuật toán quyết định độ chính xác của vùng khi chỉnh sau sinh.** Với WAV đã tạo, vấn đề chính là ánh xạ từ và biên âm tiết, giữ nhịp và giữ dấu thanh. WhisperX hiện chỉ định một mô hình Wav2Vec2 cho tiếng Việt. Có thể thử căn chỉnh bắt buộc giữa văn bản gốc và WAV, đối chiếu các mốc với người nghe, rồi mới chỉnh vùng hoặc chèn khoảng nghỉ. FastSpeech 2 là ví dụ nghiên cứu về điều kiện thời lượng, cao độ và năng lượng trong quá trình sinh. Nghiên cứu âm học tiếng Việt ghi nhận cả đường cao độ và chất giọng góp phần phân biệt thanh điệu. [WhisperX](https://github.com/m-bain/whisperX/blob/main/whisperx/alignment.py), [FastSpeech 2](https://arxiv.org/abs/2006.04558), [nghiên cứu thanh điệu tiếng Việt](https://www.isca-archive.org/icslp_2002/tuan02_icslp.html)

## Thử nghiệm nên làm tiếp

1. **Chọn đúng vùng trước khi đổi âm thanh.** Dùng lại WAV hiện có, thử căn chỉnh theo văn bản gốc với WhisperX trên CPU và đối chiếu mốc đầu/cuối thủ công cho các cụm ở đầu, giữa, cuối câu và cụm lặp. Báo cáo sai số mốc cùng số vùng bị từ chối hay chọn nhầm. Khi cả tiếng có mốc thì có thể chèn khoảng lặng ở khe sẵn có, ví dụ 250 hoặc 500 ms, rồi đo và nghe lại tổng khoảng nghỉ. Mốc sát phụ âm cần xử lý cẩn thận để khỏi cắt tiếng.
2. **Đo nhấn theo vị trí trên cùng một câu.** Ví dụ giữ nguyên câu “Lan chọn sách màu xanh, còn Minh chọn sách màu đỏ.” Tạo một bản thường, một bản nhấn “màu xanh” và một bản nhấn “màu đỏ”. Trộn thứ tự, cân bằng độ lớn giữa các clip và hỏi người nghe cụm nào nổi bật, có thể chọn “không rõ”. So với hai đối chứng dễ làm là dấu phẩy và chỉ tăng âm lượng. Thử vị trí giữa câu và nhiều dấu thanh trước khi thử chỉnh cao độ nhẹ với chuyển tiếp mượt. Nếu người nghe không xác định được vị trí hoặc sai chữ tăng, ghi lại giới hạn của cách đó.
3. **Xác minh cảm xúc toàn câu bằng giọng thật của web.** Dùng giọng có sẵn và mẫu clone đã được phép sử dụng, giữ nguyên văn bản và giọng trong mỗi cặp. Thử “Mặc định” so với “Vui”, với vài câu đã chốt trước và nhiều seed. Đo thời gian tạo khi vừa nạp và khi model đã sẵn sàng. Nếu kết quả nghe lặp lại tốt, thử đưa vào giao diện với nhãn “Cảm xúc toàn câu” và khóa theo engine hỗ trợ.
4. **Báo riêng từng tiêu chí của bài nghe.** Vị trí nhấn hoặc cảm xúc có được nhận ra, lời có dễ hiểu và đúng dấu, câu có tự nhiên, giọng có giống mẫu. Với độ giống, dùng bản thu thứ hai của cùng người đọc câu khác làm đối chứng cùng người, thêm giọng khác làm đối chứng khác người, rồi đối chiếu người nghe với cosine similarity từ mô hình xác minh người nói như ECAPA-TDNN. Ghi cosine theo thang của mô hình, kèm phép đo trên hai nhóm đối chứng. Với độ rõ, có thể đo tỷ lệ lỗi âm tiết sau chuẩn hóa và kiểm tra thủ công các lỗi đáng ngờ. [ECAPA-TDNN](https://arxiv.org/abs/2005.07143), [VLSP ASR](https://vlsp.org.vn/vlsp2022/eval/asr)

Với mục tiêu đồ án, phép thử dịch chuyển điểm nhấn giữa hai cụm trong cùng câu trực tiếp kiểm tra tính năng bôi đen mà nhóm muốn làm. Phép thử cảm xúc toàn câu kiểm tra một khả năng riêng mà người dùng đã nghe được. Các số đo hiện tại đủ để thiết kế hai bài thử này, còn số liệu chất lượng trên web phụ thuộc vào lượt thử với giọng và backend thật.

## Bản thử chỉnh cao độ theo cụm

Đã sửa bộ dò Whisper hiện tại để giữ các tiếng thiếu mốc ở đúng vị trí trong chuỗi nhận dạng. Cụm bị từ chối nếu một tiếng bên trong thiếu mốc hoặc nếu cụm xuất hiện nhiều lần, kể cả khi chỉ một lần có mốc đầy đủ. Sáu bài kiểm thử Python và một lượt demo WAV bằng Whisper thật đều qua.

Bản thử mới dùng hai WAV nguyên câu do IndexTTS2 tạo trước đó trên hai giọng mẫu khác nhau. Căn chỉnh CTC chạy trên CPU theo văn bản gốc bằng checkpoint Wav2Vec2 tiếng Việt được WhisperX liệt kê. Script nạp đầy đủ cả ba khối biến đổi trước đầu CTC của checkpoint. Praat thay đổi đường cao độ tối đa 2 bán âm với chuyển tiếp mượt, cân RMS vùng chỉnh và giữ nguyên mẫu ngoài vùng trước khi cân RMS cả clip cho bài nghe. Mỗi câu có năm phiên bản với nhãn ẩn, gồm một bản gốc, hai bản tăng âm lượng cục bộ và hai bản chỉnh cao độ tại hai vị trí khác nhau. [Model căn chỉnh](https://huggingface.co/nguyenvulebinh/wav2vec2-base-vi-vlsp2020), [Praat qua Parselmouth](https://parselmouth.readthedocs.io/en/stable/examples/pitch_manipulation.html)

| Cụm | Vùng căn chỉnh | Mức đổi F0 trung vị đo được |
|---|---:|---:|
| hành trình | 1,44–1,80 s | +1,92 bán âm |
| hai người bạn | 2,84–3,30 s | +1,98 bán âm |
| bắt đầu | 1,00–1,28 s | +1,73 bán âm |
| rất thú vị | 1,98–2,48 s | +1,98 bán âm |

Mười WAV giữ nguyên số mẫu. Bộ nhận dạng CTC cho cùng chuỗi chữ trước và sau chỉnh ở cả mười clip. Đây là phép kiểm tra tự động bằng cùng checkpoint, còn dấu thanh và độ tự nhiên cần nghe đối chiếu. Mốc CTC bám vào khung mô hình gán cho ký tự, vì vậy biên âm tiết đầy đủ vẫn cần xác nhận thủ công.

Trong ca kiểm tra nhân đôi cùng một WAV và chèn 300 ms im lặng, cụm “rất thú vị” được căn ở 1,98–2,48 s và 6,04–6,56 s. Khoảng cách quan sát giữa hai lần lệch dưới 14 ms so với khoảng cách đã biết của phép ghép. Chỉ chỉnh lần thứ hai giữ nguyên toàn bộ mẫu trước vùng đó. Đây là kiểm tra trên WAV lặp nhân tạo. Bộ dò trong luồng web hiện vẫn yêu cầu cụm duy nhất.

Trang nghe tại `http://127.0.0.1:18806/local-pitch/`. Script `scripts/prosody_local_pitch_probe.py` dùng `praat-parselmouth` 0.4.7 và checkpoint `nguyenvulebinh/wav2vec2-base-vi-vlsp2020` revision `50a30dadb3ec98a0d4cdb1eb1ea315aff538f7c2` ở `tmp/prosody-aligner-vi/`. Số liệu của lượt chạy ở `tmp/prosody-model-probe/local-pitch/report.json`. Checkpoint phát hành theo CC BY-NC 4.0 và đường chỉnh cao độ hiện dùng trong phép thử local.

Người dùng nghe các bản chỉnh 2 bán âm và nhận xét cụm được chọn nghe nổi bật và mạnh mẽ hơn. Nhận xét được báo chung cho các bản đã chỉnh, chưa có lựa chọn theo từng clip để tính tỷ lệ nhận đúng.

Lượt thử độ mạnh dùng lại hai câu và giữ cố định cụm “hành trình” hoặc “rất thú vị” trong từng câu. Lệnh `python scripts/prosody_local_pitch_probe.py --compare-strength` tạo ba bản cho mỗi câu, gồm gốc, nâng tối đa 1 bán âm và nâng tối đa 2 bán âm. Chênh F0 trung vị đo được lần lượt là +0,95/+1,92 và +0,98/+1,98 bán âm. Cả sáu WAV giữ số mẫu và kết quả chép CTC so với câu gốc. Các bản trong mỗi câu được cân RMS và ẩn mức chỉnh trên trang `http://127.0.0.1:18806/local-pitch/strength/`. Cần nghe tiếp để chọn mức nghe rõ và giữ được dấu thanh.

Sau khi nghe cặp mức nhấn, người dùng nhận xét bản 1 bán âm có vẻ rõ chữ hơn và bản 2 bán âm nghe mạnh hơn. Chọn 1 bán âm làm mức mặc định của bản thử và giữ 2 bán âm cho tùy chọn nhấn mạnh. Đây là lựa chọn ban đầu dựa trên phản hồi nghe, cần kiểm tra tiếp với giọng có sẵn và giọng clone của web.

## Demo chọn cụm trên giọng có sẵn và giọng clone

[Trang thử local](http://127.0.0.1:18807/) dùng hai câu tiếng Việt, mỗi câu có WAV của Adam (giọng có sẵn của VieNeu) và WAV clone từ mẫu thử. Trang nhận vùng bôi đen theo vị trí trong văn bản, đặt Nhấn nhẹ làm mặc định và cho phát bản gốc cùng bản chỉnh. Toàn bộ WAV được lấy từ các phép thử VieNeu đã có. Web chính cần cấu hình DB, R2, Clerk và backend TTS để kiểm tra với giọng thật của sản phẩm.

| Mẫu | Cụm | F0 trung vị ở Nhấn nhẹ | F0 trung vị ở Nhấn mạnh |
|---|---|---:|---:|
| Adam | rất thú vị | +0,98 bán âm | +1,98 bán âm |
| Clone | rất thú vị | +0,97 bán âm | +1,97 bán âm |
| Adam | rất hay | +0,68 bán âm | +1,78 bán âm |
| Clone | rất hay | +0,83 bán âm | +1,73 bán âm |

Tám lượt chỉnh giữ nguyên số mẫu và tần số lấy mẫu. CTC nhận đúng nội dung của bốn WAV nguồn. Đã kiểm tra trên Edge thao tác chọn cụm khác, đổi giọng và tải WAV. Các giá trị F0 là ước lượng trên vùng căn chỉnh. Cần nghe để đánh giá độ rõ chữ và thanh điệu trên từng giọng.

Chạy lại từ thư mục repo với Python đã có các gói của phép thử cao độ và Uvicorn.

```powershell
$env:PYTHONPATH = (Resolve-Path 'tmp/prosody-probe-deps').Path
$env:HF_HUB_OFFLINE = '1'
python -m uvicorn scripts.prosody_pitch_demo:app --host 127.0.0.1 --port 18807
```

## Đặt khoảng nghỉ và chuẩn bị thử Fish Speech

Trang local ở cổng 18807 có thêm thao tác **Thêm khoảng nghỉ**. Người dùng đặt con trỏ giữa hai từ và chọn thêm 250 hoặc 500 ms. Từ mốc CTC của hai từ kề nhau, bộ xử lý tìm một cửa sổ 12 ms có năng lượng thấp trong khe. Nếu không tìm được khe đủ yên, trang yêu cầu thử vị trí khác. Khi chèn, bộ xử lý làm mờ mép 3 ms để tránh nhảy biên độ đột ngột. Thời gian được chọn là phần nghỉ **thêm vào**, vì câu gốc có thể đã có một khoảng nghỉ tự nhiên.

Đã kiểm tra hai mức trên hai câu và hai giọng VieNeu. Tám WAV ở 48 kHz tăng đúng 12.000 hoặc 24.000 mẫu. Các mẫu tiếng nói ngoài mép chèn vẫn khớp bản gốc. Đã kiểm tra một vị trí giữa từ bị từ chối, chuyển qua lại giữa nhấn cụm và ngắt nghỉ trên Edge và tải WAV. Muốn nghe chỗ nghỉ ở giữa câu, dùng vị trí có sẵn sau “Hôm nay” hoặc “ý tưởng”. Đây là demo trên các WAV local, còn chất lượng khe cắt cho văn bản bất kỳ cần thử thêm.

Đã tải [checkpoint Fish S2 Pro Q4 của s2.cpp](https://huggingface.co/rodrigomt/s2-pro-gguf/tree/a7320690b5585b03b20ed6484b55926f3015f48d) và tokenizer vào `tmp/fish-s2-probe/model/`. Gói Windows Vulkan từ [audio.cpp v0.9.7](https://github.com/0xShug0/audio.cpp/releases/tag/v0.9.7) đã tải và giải nén. Windows Code Integrity (sự kiện 3077) từ chối tải `ggml.dll` và `ggml-base.dll` theo chính sách ký mã. Lệnh `--help` thoát với mã `0xc0e90002` trước khi model được nạp. Chưa có WAV Fish để đánh giá và máy chưa có distro WSL.

Khi có bộ chạy được phép, phép thử đầu giữ cùng mẫu giọng và seed trong ba bản của câu “Lan chọn sách màu xanh, còn Minh chọn sách màu đỏ.” Bản gốc không có thẻ. Hai bản còn lại đặt cùng thẻ `[emphasis]` ngay trước “màu xanh” hoặc “màu đỏ”. Hỏi người nghe cụm nào nổi bật và kiểm tra lời đọc, đặc điểm giọng và mức thay đổi ngoài vùng được đánh dấu. Giữ bản Q4 và chương trình chạy trong manifest để phân biệt kết quả phép thử local với model gốc.

## Nghe thử mức nhẹ trên vùng có cao độ cao

Trang [nghe thử mức nhẹ](http://127.0.0.1:18806/local-pitch/gentle/) có bốn nhóm ẩn nhãn. Mỗi nhóm giữ một WAV gốc làm nguồn cho cả ba bản, gồm bản gốc, nâng tối đa 0,5 bán âm và nâng tối đa 1 bán âm. Các bản trong mỗi nhóm có cùng thời lượng và mức RMS. Người nghe chọn bản có điểm nhấn rõ, vẫn dễ nghe và đúng dấu, hoặc ghi “không rõ khác biệt”.

| Giọng | Cụm | Phân vị 90 F0 gốc | Thay đổi trung vị F0 với mức 0,5 / 1 |
|---|---|---:|---:|
| Piper VAIS-1000 | đặt vé sớm | 289,9 Hz | +0,43 / +0,88 bán âm |
| Piper VAIS-1000 | rất mới | 402,5 Hz | +0,45 / +0,83 bán âm |
| VieNeu clone | rất thú vị | 323,5 Hz | +0,48 / +0,97 bán âm |
| VieNeu clone | ý tưởng rất hay | 364,9 Hz | +0,51 / +1,01 bán âm |

Windows chặn thư viện phát âm `sea_g2p_rs` khi thử sinh từ hai giọng nữ preset của VieNeu. Bản nghe dùng giọng nữ Piper VAIS-1000 đã chạy được và WAV VieNeu clone đã tạo trước đó. Đối với mẫu clone, mô tả dựa trên cao độ đo được của WAV. Cả 12 WAV giữ số mẫu trong nhóm và bộ nhận dạng CTC chép đúng các từ của câu gốc. Số đo và bản chép là kiểm tra kỹ thuật. Độ dễ nghe và độ rõ điểm nhấn cần đánh giá bằng tai trước khi chọn mức mặc định mới.

Để chạy lại, dùng môi trường Piper cho `scripts/prosody_piper_gentle_sources.py`, rồi chạy `python scripts/prosody_local_pitch_probe.py --gentle-strength` với môi trường của phép thử cao độ. Báo cáo kỹ thuật nằm ở `tmp/prosody-model-probe/local-pitch/gentle/report.json`.

Ngày 03/12/2026, người dùng chọn giữ **Nhấn nhẹ (+1 bán âm)** làm mặc định. Phản hồi xác nhận lựa chọn chung cho bản thử.
