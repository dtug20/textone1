# Thử IndexTTS2 tiếng Việt với vector cảm xúc trên máy local

Ngày thử: 01/12/2026. Nhánh: `feat/web-prosody-emphasis`. Đây là phép thử kỹ thuật trên **hai câu và một WAV giọng mẫu công khai**, chưa phải kết luận về độ tự nhiên, độ giống giọng hoặc khả năng nhấn đúng cụm.

## Thiết lập

- Model: [dinhthuan/index-tts-2-vietnamese](https://huggingface.co/dinhthuan/index-tts-2-vietnamese), revision `4bbf2dea317dc2b6f1abfb526da373efc980745b`. Mã IndexTTS2 upstream: [index-tts/index-tts](https://github.com/index-tts/index-tts), commit `d9e41aac89fd00b3d71497fddb287b7f24613712`.
- GPU: RTX 3050 6 GiB; RAM vật lý 16 GiB. Dùng FP16 cho phần được upstream hỗ trợ, tắt QwenEmotion vì phép thử nhập vector cảm xúc trực tiếp. Chuyển bộ mã hóa giọng mẫu Wav2Vec2-BERT sang CPU sau khi nạp; giữ embedding giọng mẫu cho các câu tiếp theo. Bản chạy nguyên gốc chiếm hết VRAM ngay sau khi nạp nên đã dừng trước khi tạo WAV.
- Giọng mẫu: `tmp/viterbox-local/wavs/00c3bca9-4885-4b2e-8139-10e09df6143c.wav`, dài 9,65 giây, cùng tệp công khai từng dùng cho phép thử Viterbox. Không dùng giọng của người dùng.
- Hai câu gốc: “Hôm nay chúng ta sẽ bắt đầu một hành trình rất thú vị.” và “Bạn vừa đưa ra một ý tưởng rất hay.” Mỗi câu có bản bình thường và bản vector `[0.65, 0, 0, 0, 0, 0, 0, 0]` (happy). Cùng seed 42 trong mỗi cặp; giới hạn 400 mel token để tránh sinh kéo dài bất thường.
- Mã chạy: [`scripts/prosody_indextts_probe.py`](../../scripts/prosody_indextts_probe.py). Manifest model, WAV và số liệu chi tiết nằm trong `tmp/prosody-indextts-probe/`; trang nghe A/B tại `http://127.0.0.1:18806/#indextts` khi server local đang bật.

## Kết quả

| Câu | Bản | Thời lượng | Thời gian tạo sau khi nạp | Cụm cuối do Whisper ước lượng | F0 trung vị cụm cuối do YIN ước lượng |
|---|---|---:|---:|---:|---:|
| “... rất thú vị” | Bình thường | 3,77 s | 17,70 s, gồm xử lý giọng mẫu lần đầu | 1,04 s | 260,7 Hz |
| “... rất thú vị” | Happy 0,65 | 4,13 s | 9,21 s | 1,12 s | 271,9 Hz |
| “... rất hay” | Bình thường | 3,75 s | 8,82 s | 0,98 s | 281,7 Hz |
| “... rất hay” | Happy 0,65 | 3,51 s | 8,16 s | 0,92 s | 279,6 Hz |

Whisper-small chép đúng toàn bộ từ trong bốn WAV, theo bản chép tự động. Con số này không thay thế kiểm tra nghe thủ công. Thời gian nạp model khoảng 20 giây. PyTorch báo đỉnh bộ nhớ GPU được cấp phát là 5.183 MiB; lúc chạy toàn hệ thống GPU dùng xấp xỉ 5,8 GiB, RAM trống hạ đến khoảng 0,4–0,7 GiB. Máy này chạy được phép thử từng lượt nhưng còn quá sát giới hạn tài nguyên để coi là cấu hình host ổn định.

Trước khi cố định seed và giới hạn token, một lượt thử câu thứ hai sinh đến giới hạn mặc định 1.500 mel token; lượt đó đã dừng, không đưa vào bảng. Bốn bản trong bảng dùng seed và giới hạn như nhau. Cần thử thêm nhiều seed và câu để đánh giá độ ổn định.

## Diễn giải và việc tiếp theo

Vector cảm xúc tạo thay đổi đo được ở **cả câu**, nhưng thay đổi tại cụm cuối không cùng chiều ở hai câu. Từ phép thử này chưa thể kết luận IndexTTS2 làm nổi bật một từ/cụm được chọn. Giao diện web chưa được nối với model này.

Người nghe cần so sánh mù từng cặp về: cảm xúc có nghe rõ không; cụm “rất thú vị”/“rất hay” có thật sự nổi bật đúng chỗ không; giọng có giống WAV mẫu và câu có tự nhiên không; có từ nào bị đọc sai không. Nếu bản toàn câu đạt, bước kế tiếp là thử tạo đoạn có cảm xúc riêng và ghép ở ranh giới cụm, đối chiếu với bản nguyên câu để xem chỗ ghép có gượng hoặc đổi giọng không. Chỉ làm nút cảm xúc theo cụm trên web sau khi đường này vượt kiểm tra nghe.

## Thử tiếp ngày 02/12/2026 sau nhận xét của người nghe

Người dùng nghe bốn WAV đầu và nhận xét bản “vui” 0,65 khác bản thường không nhiều. Vì vậy phép thử tiếp dùng **cùng seed 42, cùng giọng mẫu và cùng câu thứ nhất** để tách hai câu hỏi: mức cảm xúc mạnh có tác động rõ hơn không; sinh riêng cụm có đặt tác động đúng chỗ không. Mã thử dùng `infer-followup` và `analyze`; WAV và số đo nằm trong `tmp/prosody-indextts-followup/`, trang nghe tại `http://127.0.0.1:18806/#indextts-followup`.

| Bản | Thời lượng | Whisper chép lời | F0 trung vị cụm cuối ước lượng |
|---|---:|---|---:|
| Nguyên câu bình thường | 3,77 s | Đúng câu | 260,7 Hz |
| Nguyên câu, happy 1,0 | 4,33 s | Đúng câu | 278,6 Hz |
| Nguyên câu, surprised 1,0 | 3,47 s | Đúng câu | 263,4 Hz |
| Ghép hai đoạn đều bình thường | 5,59 s | Đúng câu khi nghe cả bản ghép | 262,5 Hz, mốc từ thiếu ổn định ở chỗ ghép |
| Ghép đoạn trước bình thường và “rất thú vị” surprised 1,0 | 6,15 s | Đúng câu khi nghe cả bản ghép | 272,4 Hz, mốc từ thiếu ổn định ở chỗ ghép |

Riêng cụm “rất thú vị” dài 1,89 s ở bản bình thường và 2,45 s ở bản surprised. Whisper chép sai cụm khi nghe tệp bình thường **riêng lẻ** nhưng chép đúng khi nghe tệp surprised hoặc cả câu ghép; đây là tín hiệu cần nghe thủ công, không đủ để kết luận model phát âm sai. Việc ghép thêm 50 ms im lặng và làm mờ 12 ms ở mép hai đoạn vẫn làm bản ghép dài hơn câu nguyên 1,82–2,37 s. Nguy cơ mất nhịp và đổi ngữ điệu ở chỗ ghép phải được người nghe kiểm tra.

Một lượt nạp bị Windows Application Control chặn DLL của `kaldifst`; chạy lại nạp được và báo cáo phép thử ghi `normalizer: upstream-wetext`. Script có đường chuẩn hóa văn bản đơn giản cho **các câu sạch trong phép thử** nếu chính sách chặn tái diễn; lần chạy tạo bảng trên không dùng đường đó. Không thay thế hoặc vô hiệu chính sách bảo vệ của máy.

**Kết luận hiện tại:** tăng vector cảm xúc toàn câu có tác động tới thời lượng/cao độ nhưng chưa cho nhấn có chọn lọc. Tách cụm đặt cảm xúc đúng vùng hơn về mặt xử lý nhưng tạo nhịp dài hơn nhiều và có tín hiệu rủi ro về phát âm. Cần nhận xét nghe trước khi quyết định tiếp tục hướng ghép hoặc đổi model; chưa tích hợp bản thử này vào web.

## Phản hồi nghe và kiểm tra thêm ngày 02/12/2026

Người dùng nghe trang so sánh và nhận xét giọng **giống mẫu, rõ chữ hơn**, đồng thời chọn **bản tạo nguyên câu** khi được hỏi bản nào ổn hơn bản tách cụm. Đây là nhận xét của một người nghe trên các WAV thử, không phải điểm đo độ giống giọng hay kết quả đánh giá mù. Vì vậy hướng thử tiếp là giữ nguyên câu và áp dụng cảm xúc cho cả câu. Chưa có bằng chứng để trình bày nút cảm xúc trên một cụm như đã hoạt động tốt.

Để kiểm tra nhận xét trên giọng khác, lệnh `infer-validation` dùng WAV mẫu công khai thứ hai `tmp/viterbox-local/wavs/69ffe205-c99f-4487-b0ac-6a589a548815.wav` (3,64 giây), cùng seed 42. Hai câu có bản thường và bản `happy` 1,0 toàn câu. Câu đầu có cụm “rất thú vị” ở giữa câu, nhưng model vẫn nhận cảm xúc trên cả câu. WAV và báo cáo ở `tmp/prosody-indextts-validation/`; trang nghe riêng tại `http://127.0.0.1:18806/prosody-indextts-validation/`.

| Câu | Bản thường | Happy 1,0 | Chép lời tự động |
|---|---:|---:|---|
| “Cuốn sách này kể về một hành trình rất thú vị của hai người bạn.” | 3,91 s | 4,64 s | Whisper nghe “Cuốn” thành “Quấn” ở bản thường; bản happy nhận đúng từ này. “Hai” được viết thành số “2” ở cả hai bản. |
| “Bạn vừa đưa ra một ý tưởng rất hay.” | 4,11 s | 4,14 s | Whisper ghi đúng các từ chính ở cả hai bản. |

Whisper bị lỗi khi tính mốc từng từ cho cả bốn clip này, nên script chỉ giữ bản chép lời; không có số đo cao độ đáng tin cho riêng cụm giữa câu. Sau khi nghe cặp mới, người dùng nhận xét **bản vui toàn câu nghe vui hơn và truyền cảm hơn**. Đây là bằng chứng nghe ban đầu cho điều khiển cảm xúc toàn câu trên giọng mẫu thứ hai; chưa có đánh giá mù hoặc nhiều người nghe. Người dùng chưa kết luận riêng về từ “Cuốn” ở bản thường. Máy local vẫn chỉ đủ tài nguyên để chạy thử từng lượt; thử nghiệm này chưa chứng minh có thể host dịch vụ ổn định hoặc điều khiển cảm xúc riêng từng từ.

## Thiết kế bộ nghe mù cảm xúc toàn câu

Chế độ `infer-emotions` dùng hai câu tiếng Việt có nội dung trung tính. Chạy riêng cho mỗi giọng mẫu với cùng seed 42. Mỗi câu có ba bản gồm Mặc định (không nhập vector), Vui (`happy` 1,0) và Buồn (`sad` 0,8). Bản Mặc định có thể mang sắc thái từ giọng tham chiếu. Phép thử so sánh ba preset ở mức cấu hình này.

Script `scripts/prosody_emotion_listen.py` tạo bốn nhóm nghe, xáo vị trí các bản trong mỗi nhóm và cân bằng RMS toàn clip bằng hệ số khuếch đại chung cho từng tệp. WAV gốc dùng để đối chiếu thời lượng và thời gian sinh. Người nghe chọn bản Vui, bản Buồn, bản đọc rõ và giữ giọng nhất. Có thể ghi “không rõ” rồi đối chiếu nhãn sau khi nghe.

## Kết quả chạy local ngày 03/12/2026

Đã tạo đủ 12 bản từ hai giọng mẫu dài 9,65 giây và 3,64 giây. Bản dài 3,01–4,01 giây. Hai lượt đều chạy bộ chuẩn hóa văn bản của upstream và đạt đỉnh 5.183 MiB VRAM cấp phát qua PyTorch. Lúc model đã xử lý giọng mẫu, thời gian sinh nằm trong khoảng 6,04–10,86 giây mỗi câu, trung vị 7,89 giây trên 10 bản. Bản đầu của mỗi giọng tốn 14,89–20,94 giây sau khi nạp model. Riêng bước nạp trọng số mất 21,59–23,90 giây, chưa tính thời gian khởi động Python và import.

Whisper Small chép khớp văn bản của 12/12 bản sau khi chuẩn hóa chữ hoa và dấu câu. Phép kiểm tra này xác nhận lời chép tự động trên hai câu thử.

Trang nghe thử trên local có 12 bản được cân bằng ở −23 dBFS RMS và hai giọng mẫu để đối chiếu. Đã kiểm tra thời lượng và tần số lấy mẫu giữ nguyên sau khi cân bằng, không có clip chạm trần. Báo cáo từng lượt và lời chép ở `tmp/prosody-indextts-emotions/`, trang nghe ở `tmp/prosody-model-probe/emotions/`.

Sau khi nghe thử, người dùng đánh giá kết quả khá ổn và cho biết phân biệt được ba bản Vui, Buồn và Mặc định. Đây là phản hồi định tính của một người nghe trên bộ thử. Chưa có phiếu chọn theo từng nhóm để tính tỷ lệ nhận diện, hoặc điểm về độ tự nhiên và độ giống giọng mẫu.

## Hiệu chỉnh cường độ theo giọng ngày 05/12/2026

Giữ cùng checkpoint IndexTTS2, câu “Hôm nay chúng ta sẽ gặp lại nhau.” và seed 42. Với mỗi giọng, thử Vui ở `0.25`, `0.50`, `0.75`, `1.00` và Buồn ở `0.25`, `0.50`, `0.80`, `1.00`. Trang nghe ẩn nhãn và trọng số. Người nghe đánh dấu cảm xúc nhận ra, cường độ và độ giống giọng trên thang 1–5, cùng lựa chọn lời rõ hay có chỗ khó nghe.

Với từng cặp giọng và cảm xúc, bộ chọn loại bản có tỷ lệ nhận đúng cảm xúc hoặc rõ lời dưới 75%, hoặc trung vị độ giống giọng dưới 3/5. Đây là các ngưỡng đặt trước cho bản thử. Bộ chọn dùng trung vị cường độ trong các phiếu nhận đúng cảm xúc, rồi tìm nhiều mức nhất có trọng số tăng dần. Các khoảng cường độ cho Nhẹ, Vừa và Mạnh lần lượt là 1–2, 2,5–3,5 và 4–5. Trong cùng số mức, ưu tiên gần điểm mục tiêu 2, 3 và 4, sau đó ưu tiên độ giống giọng, tỷ lệ nhận đúng và lời rõ. Mức thiếu mẫu đạt điều kiện được để trống.

Hai câu dành riêng để kiểm tra là “Lịch làm việc sẽ được gửi vào chiều mai.” và “Tôi vừa đặt tài liệu lên bàn cạnh cửa sổ.” Chế độ `infer-holdout` tạo cặp bản mức Vừa đã hiệu chỉnh và preset cố định `happy=1.0` hoặc `sad=0.8`, dùng cùng văn bản, giọng và seed. Nếu hai trọng số bằng nhau thì không tạo cặp trùng. Nếu chưa chọn được mức Vừa thì cặp đó không đủ dữ liệu để so sánh.

`infer-calibration` tạo báo cáo từng giọng. `scripts/prosody_emotion_calibration_page.py` dựng trang và lưu bảng ánh xạ mã bản đọc riêng ngoài thư mục phục vụ. `scripts/prosody_emotion_calibrate.py` nhận bảng ánh xạ cùng một hoặc nhiều phiếu đã hoàn thành để sinh cấu hình cho `infer-holdout --profile`. Bộ chọn đã được kiểm tra với phiếu giả lập.

Đã sinh 16 bản đọc trên máy local. Whisper Small chép khớp câu gốc ở cả 16 bản sau khi chuẩn hóa chữ hoa và dấu câu. Trang đánh giá cân bằng các bản ở −23 dBFS RMS và giữ hai giọng mẫu để đối chiếu. Audio, lời chép và bảng ánh xạ lưu tại `tmp/prosody-emotion-calibration-2026-12-05/`. Cấu hình hiệu chỉnh và kết luận so sánh cần phiếu nghe thật.

Ngày 06/12/2026, người dùng nhận xét các bản đều rõ lời. Với mẫu giọng nam, người nghe khó xác định cảm xúc dù một số bản có vẻ đọc nhanh hơn. Với mẫu giọng nữ, cảm xúc Vui nghe rõ rệt hơn. Đây là nhận xét trên hai giọng mẫu, chưa có điểm hoặc mã từng bản để chọn trọng số cho Nhẹ, Vừa và Mạnh.

Thời lượng 16 bản dao động từ 1,89 đến 3,65 giây trên cùng câu. Bản ngắn nhất dùng trọng số Buồn `1.00`. Thời lượng tổng hợp phản ánh cả nhịp đọc và khoảng nghỉ. Bộ chọn tiếp tục dùng nhãn cảm xúc do người nghe chọn để đánh giá khả năng nhận diện.

Ở lượt nghe rút gọn sau đó, người dùng nhận B02 và B08 là bình thường, B06 là vui, B07 là buồn. Cả bốn bản sinh từ preset Vui trên giọng B. Các trọng số tương ứng là `0.50`, `0.75`, `1.00` và `0.25`. Như vậy người nghe nhận ra Vui ở một bản thuộc nhóm B trong lượt này, đúng với trọng số của preset Vui cố định. Trong cùng lượt, người dùng cho biết cảm xúc trên mẫu giọng nữ vẫn chưa rõ. Chưa có điểm cường độ hay độ giống giọng để chọn mức Vừa, và chưa có kết quả đối chứng trên câu mới.

## So sánh với mẫu audio cảm xúc

B06 là bản Vui `1.00` của giọng B và được người nghe xác nhận là vui. Lượt thử tiếp dùng chính WAV nguồn của B06 làm mẫu cảm xúc qua `emo_audio_prompt`, ở mức `emo_alpha=0.75`. Đối chứng tiếp tục dùng preset Vui `1.00`. Trong mỗi cặp, hai bản có cùng WAV giọng mẫu, cùng văn bản và seed 42. Trên giọng A, cần nghe kỹ xem bản dùng B06 có giữ được đặc điểm của giọng mẫu A hay không.

`infer-emotion-reference` tạo 8 bản trên hai câu dành riêng, mỗi giọng chạy một lượt. Truyền `--emotion-reference tmp/prosody-emotion-calibration-2026-12-05/b/output/calibration_happy_100.wav` và đổi `--reference` cùng `--root` cho từng giọng. Dùng `scripts/prosody_emotion_listen.py` với hai thư mục kết quả để dựng bốn cặp nghe mù.

Đã chạy đủ hai giọng và 8 bản trên RTX 3050. Audio dài 3,17–4,01 giây và mức VRAM cấp phát đỉnh qua PyTorch là 5.183 MiB. Hai lượt đều dùng bộ chuẩn hóa upstream. Các bản dùng mẫu B06 sinh trong 7,31–9,00 giây mỗi câu sau khi model đã xử lý giọng mẫu. Trang nghe cân bằng ở −23 dBFS RMS, giữ nguyên thời lượng và đặt mỗi phương pháp ở vị trí đầu một lần trên từng giọng và từng câu.

Whisper Small chép khớp 5/8 bản sau khi chuẩn hóa chữ hoa và dấu câu. Bốn bản câu “Lịch làm việc sẽ được gửi vào chiều mai.” đều khớp. Với câu còn lại, chép lời tự động lệch ở một bản preset cố định và hai bản dùng mẫu B06. Các từ được nhận khác gồm “đặt”, “bàn”, “cạnh” và “sổ”. Cần nghe lại để xác định sai khác đến từ phát âm hay nhận dạng. Audio gốc và chép lời lưu ở `tmp/prosody-emotion-reference/`. Độ rõ cảm xúc và độ giống giọng còn chờ đánh giá nghe.

Ngày 07/12/2026, người dùng chọn bản 1 của nhóm 1 và bản 2 của nhóm 3 là các bản nghe Vui rõ hơn. Cả hai bản dùng preset Vui cố định `1.00`, trên hai giọng mẫu khác nhau và cùng câu “Lịch làm việc sẽ được gửi vào chiều mai.” Với câu “Tôi vừa đặt tài liệu lên bàn cạnh cửa sổ.”, người dùng nhận xét phần Vui ở nhóm 2 nghe như Buồn và chưa xác định được cảm xúc ở nhóm 4. Câu thứ hai cũng tập trung cả ba bản chép lời lệch. Lượt nghe này có hai cặp người dùng chọn preset cố định, trên cùng một câu. Chưa có lựa chọn theo bản ở câu thứ hai hoặc điểm độ giống giọng.

## Phạm vi bản chốt cho đồ án

Đây là nguyên mẫu **điều khiển và đánh giá cảm xúc toàn câu cho TTS tiếng Việt**, chạy độc lập trên máy local. Vector cảm xúc và khả năng dẫn cảm xúc bằng WAV thuộc về IndexTTS2. Phần triển khai của nhóm gồm cấu hình các phép thử, trang nghe mù và thuật toán chọn trọng số theo giọng từ phiếu đánh giá. Tính năng nhấn từ/cụm trên web thuộc phần điều khiển ngữ điệu đã triển khai riêng.

| Lượt thử | Bằng chứng hiện có |
|---|---|
| Mặc định, Vui và Buồn | 12 bản trên hai giọng và hai câu. Whisper chép khớp 12/12. Một người nghe cho biết phân biệt được ba trạng thái. |
| Hiệu chỉnh cường độ | 16 bản trên một câu và hai giọng. Whisper chép khớp 16/16. Bộ chọn Nhẹ, Vừa, Mạnh đã chạy với phiếu giả lập. Phản hồi thật chưa đủ để chọn cấu hình theo giọng. |
| Preset cố định và dẫn cảm xúc bằng B06 | 8 bản trên hai câu mới và hai giọng. Whisper chép khớp 5/8. Người nghe chọn preset Vui `1.00` ở hai cặp của cùng một câu. |

Chỉ số chép lời phản ánh kết quả nhận dạng tự động. Thử nghiệm có một người nghe, hai giọng mẫu và một seed cho mỗi điều kiện nên chưa đo được độ ổn định giữa các lần sinh hoặc xác lập độ giống giọng. Nguyên mẫu Emotional TTS chạy qua script và trang thử local. Phần kiểm tra nhiều seed và tích hợp vào luồng tạo giọng trên web dành cho giai đoạn tiếp theo.

### Chạy lại từ môi trường thử nghiệm

Chuẩn bị Python 3.11 với môi trường phụ thuộc của IndexTTS2, PyTorch CUDA, mã upstream và checkpoint đúng revision ở phần Thiết lập. Hai WAV giọng mẫu được lấy từ thư mục `wavs/` của Viterbox tại commit `ab17113687cb4fe327c2e1a870c09f570230ef35`. Chạy từ thư mục gốc của TexTone. Các WAV và kết quả sinh được lưu dưới `tmp/`. [Nguồn WAV mẫu](https://github.com/iamdinhthuan/viterbox-tts/tree/ab17113687cb4fe327c2e1a870c09f570230ef35/wavs)

```powershell
$python = 'tmp/index-tts-source/.venv/Scripts/python.exe'
$samples = @{
    a = 'tmp/viterbox-local/wavs/00c3bca9-4885-4b2e-8139-10e09df6143c.wav'
    b = 'tmp/viterbox-local/wavs/69ffe205-c99f-4487-b0ac-6a589a548815.wav'
}
$calibration = 'tmp/prosody-emotion-calibration-2026-12-05'
$comparison = 'tmp/prosody-emotion-reference'
foreach ($voice in 'a', 'b') {
    & $python scripts/prosody_indextts_probe.py infer-calibration --root "$calibration/$voice" --reference $samples[$voice]
    if ($LASTEXITCODE -ne 0) { throw "Calibration failed for voice $voice" }
}
& $python scripts/prosody_emotion_calibration_page.py "$calibration/a" "$calibration/b" --output "$calibration/site"
$b06 = "$calibration/b/output/calibration_happy_100.wav"
foreach ($voice in 'a', 'b') {
    & $python scripts/prosody_indextts_probe.py infer-emotion-reference --root "$comparison/$voice" --reference $samples[$voice] --emotion-reference $b06
    if ($LASTEXITCODE -ne 0) { throw "Comparison failed for voice $voice" }
}
& $python scripts/prosody_emotion_listen.py "$comparison/a" "$comparison/b" --output "$comparison/site"
& $python -m http.server 18811 --bind 127.0.0.1 --directory "$comparison/site"
```
