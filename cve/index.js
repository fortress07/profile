/* cve/index.js - Danh sách finding. Muốn thêm một CVE mới thì thêm một khối vào đây, thế là đủ.

   Cách nhanh nhất:  node tools/cve.mjs add CVE-2026-12345
   Lệnh này lấy tên gói, điểm, phiên bản, CWE và ngày công khai từ GitHub và MITRE rồi điền sẵn.

   Không cần xếp thứ tự và không phải sửa con số nào ở chỗ khác. Toà thành, danh sách, biểu đồ,
   hành trình, console và trang riêng của từng CVE đều đọc từ file này.

   Bắt buộc
     id        mã CVE, cũng là địa chỉ trang (#/CVE-2026-12345) và tên file bài viết (cve/CVE-2026-12345.js)
     date      ngày công khai, năm-tháng-ngày
     pkg       tên gói             affected  phiên bản dính lỗi
     score     điểm CVSS           vector    chép nguyên từ advisory, có cả phần CVSS:3.1/
     cwe       { số: "tên" }
     title     tiêu đề             teaser    một hai câu tóm tắt
   Không bắt buộc
     fixed     phiên bản đã sửa. Bỏ trống thì trang ghi là chưa có bản vá
     repo      kho mã trên GitHub, dạng chủ/tên        ghsa  mã GHSA. Có hai mục này thì link nguồn tự sinh
     sub       dòng phụ dưới tiêu đề
     eco       npm, pip, composer, go, rubygems hoặc rust: để tự sinh lệnh kiểm tra khi chưa có bài viết
     cover     hình nhỏ trong danh sách, ghép từ các khối của sơ đồ. Bỏ trống thì có hình vết nứt
     name, reward   chỉ dùng cho bug bounty không có mã CVE

   Chữ hiển thị viết thành cặp ["tiếng Việt", "tiếng Anh"]. Viết một chuỗi thì dùng chung cho cả hai. */
window.FINDINGS = [
  {
    id: "h1-pbf", name: "Mapbox Bug Bounty", reward: "$1,000", date: "2026-07-09",
    pkg: "pbf", repo: "mapbox/pbf",
    score: 8.1, vector: "CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:H/I:H/A:H",
    cwe: { 94: "Code Injection" },
    affected: "≤ 5.1.1", fixed: "5.1.2",
    title: ["Con số không ai kiểm tra", "The number nobody checked"],
    sub: ["Chèn mã JavaScript qua <code>field.tag</code> lúc pbf biên dịch schema",
          "JavaScript injection through <code>field.tag</code> while pbf compiles a schema"],
    teaser: ["Thư viện protobuf của Mapbox dựng mã bằng <code>new Function()</code>. Mọi định danh trong schema đều được kiểm, riêng <code>field.tag</code> thì không, đủ để mang JavaScript tùy ý vào reader và writer.",
             "Mapbox's protobuf library builds its codec with <code>new Function()</code>. Every schema identifier is validated except <code>field.tag</code>, which is enough to smuggle arbitrary JavaScript into the generated reader and writer."],
    cover: { checks: [["name", "", "ok"], ["oneof", "", "ok"], ["enum", "", "ok"], ["tag", "", "skip"]] }
  },

  {
    id: "CVE-2026-71538", date: "2026-07-07",
    pkg: "@cyclonedx/cyclonedx-npm", repo: "CycloneDX/cyclonedx-node-npm", ghsa: "GHSA-q69g-4hcv-6jg4",
    score: 8.5, vector: "CVSS:4.0/AV:L/AC:L/AT:N/PR:N/UI:P/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N",
    cwe: { 78: "OS Command Injection" },
    affected: ["5.0.0 (chỉ trên Windows)", "5.0.0 (Windows only)"], fixed: "6.0.0",
    title: ["Bản vá để sót một cánh cửa Windows", "The patch that left a Windows door open"],
    sub: ["Chèn lệnh qua <code>--workspace</code> khi tool gọi npm bằng <code>cmd.exe</code>",
          "Command injection through <code>--workspace</code> when the tool calls npm via <code>cmd.exe</code>"],
    teaser: ["Bản vá cho CVE-2026-55849 chặn được shell trên Linux nhưng để lại một nhánh <code>cmd.exe /c</code> chỉ có trên Windows. Lệnh vẫn chèn được qua <code>--workspace</code>.",
             "The patch for CVE-2026-55849 kept the shell out on Linux but left a Windows-only <code>cmd.exe /c</code> branch behind. <code>--workspace</code> still injects commands."],
    cover: { split: ["--workspace=x", "&", "calc"] }
  },

  {
    id: "CVE-2026-57207", date: "2026-06-18",
    pkg: "netbox-mcp-server", repo: "netboxlabs/netbox-mcp-server", ghsa: "GHSA-5qg7-j8mr-9477",
    score: 5.9, vector: "CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:H/I:N/A:N",
    cwe: { 306: "Missing Authentication for Critical Function", 1059: "Insufficient Technical Documentation" },
    affected: "≤ 1.2.0", fixed: "1.2.1",
    title: ["CORS không phải là ổ khoá", "CORS is not a lock"],
    sub: ["Endpoint MCP không xác thực khi chạy <code>TRANSPORT=http</code>",
          "Unauthenticated MCP endpoint under <code>TRANSPORT=http</code>"],
    teaser: ["Endpoint MCP mở toang khi chạy <code>TRANSPORT=http</code>, đọc được toàn bộ dữ liệu hạ tầng NetBox mà không cần credential.",
             "An MCP endpoint wide open under <code>TRANSPORT=http</code>, exposing all NetBox infrastructure data without any credentials."],
    cover: [{ wall: "CORS", state: "paper" }, { wall: "auth", state: "gap" }]
  },

  {
    id: "CVE-2026-55849", date: "2026-06-16",
    pkg: "@cyclonedx/cyclonedx-npm", repo: "CycloneDX/cyclonedx-node-npm", ghsa: "GHSA-v75r-vx73-82pj",
    score: 8.5, vector: "CVSS:4.0/AV:L/AC:L/AT:N/PR:N/UI:P/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N",
    cwe: { 78: "OS Command Injection" },
    affected: "≥ 2.1.0, < 5.0.0", fixed: "5.0.0",
    title: ["Một dấu chấm phẩy trong tên workspace", "One semicolon in a workspace name"],
    sub: ["Chèn lệnh hệ điều hành qua <code>--workspace</code> của cyclonedx-npm",
          "OS command injection through the <code>--workspace</code> option of cyclonedx-npm"],
    teaser: ["Chèn lệnh hệ điều hành qua option <code>--workspace</code> của một tool sinh SBOM chạy tự động trong pipeline CI/CD.",
             "OS command injection through the <code>--workspace</code> option of an SBOM generator that runs automatically inside CI/CD pipelines."],
    cover: { cut: ["--workspace=web", "; id"] }
  },

  {
    id: "CVE-2026-55640", date: "2026-06-14",
    pkg: "nextcloud-mcp-server", repo: "cbcoutinho/nextcloud-mcp-server", ghsa: "GHSA-8vh3-g2qg-2h2c",
    score: 9.1, vector: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:H/A:H",
    cwe: { 306: "Missing Authentication for Critical Function" },
    affected: "≤ 0.117.1", fixed: "0.117.2",
    title: ["Không đặt mật khẩu thì khỏi kiểm tra", "No secret set, so nothing was checked"],
    sub: ["Webhook không xác thực theo mặc định, cộng với uid lấy thẳng từ payload",
          "A webhook left unauthenticated by default, plus a uid read straight from the payload"],
    teaser: ["Webhook endpoint không xác thực theo mặc định, cộng thêm uid lấy thẳng từ payload, đủ để xoá sạch vector index của mọi user.",
             "A webhook endpoint left unauthenticated by default, plus a uid read straight from the payload, is enough to wipe every user's vector index."],
    cover: { gate: "open", sign: "if secret:", note: "None" }
  }
];
