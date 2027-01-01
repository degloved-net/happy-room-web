import {readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

const UNUSED = [
    ...['Steamworks', 'UnityEngine', 'IAPDemo.cs', 'ForcedReset.cs', 'UnityStandardAssets/Utility/SimpleActivatorMenu.cs'].map(name => `Plugins/Assembly-CSharp-firstpass/${name}`),
    ...['GifEncoder', 'GoogleMobileAds', 'Twitter', 'Demo.cs', 'FileLog.cs', 'GPGManager.cs', 'MyGoogleAnalytics.cs', 'SteamManager.cs', 'TestIAPButtonComponent.cs']
        .map(name => `Scripts/Assembly-CSharp/${name}`),
    ...['BillingMode.json', 'IAPProductCatalog.json', 'UIFakeStoreCanvas.prefab'].map(name => `Resources/${name}`),
];

const SINGLE_OBJECTS = [
    'Canvas', 'ClearScreen', 'DamagesManager', 'DecalManager', 'FatalityManager', 'Game', 'GameBackground', 'GravityEffect', 'HM_WeaponCreater',
    'HM_WeaponFormation', 'Managers', 'MaskManager', 'PlacementGrid', 'ScreenshotCamera', 'VodooEffect', 'WeaponsHideManager', 'ZeroGEffect',
];

const STEAM = [
    [/^using Steamworks;\n/gm, ''],
    [/^\t\t\tif \(!MySteamManager\.Initialized\)\s*\{\s*break;\s*\}[^]*?(?=^\t\t\tbreak;)/gm, ''],
    [/^\t*if \(!Application\.isMobilePlatform && MySteamManager\.Initialized\)\s*\{\s*Debug\.Log\(SteamFriends\.GetPersonaName\(\)\);\s*\}\n/gm, ''],
    [/(m_cloudRooms = transform\.Find\("cloud"\)\.GetComponent<Button>\(\);)/g, '$1\n\t\tm_cloudRooms.gameObject.SetActive(false);'],
    [/(m_cloudProgressAnim = transform\.Find\("cloud_progress"\)\.GetComponent<Animator>\(\);)/g, '$1\n\t\tm_cloudProgressAnim.gameObject.SetActive(false);'],
    [/\bm_shareRoom\.SetActive\(true\);/g, 'm_shareRoom.SetActive(false);'],
];

const SAVES = [
    [/(\.Serialize\(fileStream, \w+\);\s*fileStream\.Close\(\);)/g, '$1\n\t\tWebApp.SyncFiles();'],
    [/(File\.Delete\(\w+\);)/g, '$1\n\t\t\tWebApp.SyncFiles();'],
    [/(File\.WriteAllBytes\(Application\.persistentDataPath \+ "\/" \+ text, bytes\);)/g, '$1\n\t\tWebApp.SyncFiles();'],
    [/^(\t*)(PlayerPrefs\.Set\w+\([^;]*;)$/gm, '$1$2\n$1WebPrefs.Save();'],
];

const MENU = [
    [/(public void ExitToDesktop\(\)\s*\{\s*UISounds\.PlayGuiButton\(\);\s*)Application\.Quit\(\);/g, '$1WebMenu.OpenGitHub();'],
    [/m_exitText\.text = Localization\.GetText\("exit", Localization\.currentLanguage\)\.ToUpper\(\);(?=\s*m_sandboxText)/g, 'm_exitText.text = "GITHUB";'],
    [/(m_exitText = m_mainMenuButtons\.transform\.Find\("exit\/Text"\)\.gameObject\.GetComponent<Text>\(\);)/g,
        '$1\n\t\tWebMenu.AddCredits(m_mainMenuButtons.transform, m_exitText);'],
];

const GIFS = [
    [/^using (?:System\.Threading|GifEncoder);\n/gm, ''],
    [/^\tprivate (?:AnimatedGifEncoder gifEncoder|Thread m_saveThread);\n\n/gm, ''],
    [/^\tprivate void BuildGIF\(\)\n\t\{\n[^]*?^\t\}\n\n/gm, ''],
    [/^\tprivate void Quit\(\)\n\t\{\n\t\tApplication\.Quit\(\);\n\t\}\n\n/gm, ''],
    [/(public void SavePreview\(\)\n\t\{\n)[^]*?(?=^\t\}\n)/gm, '$1'],
];

const SOUND = [
    [/_instance\._masterMixer\.SetFloat\("Pitch(Music|Sound)", /g, 'WebAudio.SetPitch("$1", '],
    [/_instance\._underwaterSnapsot\.TransitionTo\(0\.05f\);/g, 'WebAudio.SetUnderwater(true);'],
    [/_instance\._defaultSnapsot\.TransitionTo\(0\.05f\);/g, 'WebAudio.SetUnderwater(false);'],
    [/(\bm_audio = GetComponent<AudioSource>\(\);)(?=\s*_weaponSoundComponent)/g, '$1\n\t\tWebAudio.Route("Direct", m_audio);'],
    [/(_menuAudioSource = components\[1\];)/g, '$1\n\t\tWebAudio.Route("Music", components);'],
    [/(?=\tpublic void Init\(float life\)\n\t\{\n\t\tm_life = life;)/g, '\tprivate void Start()\n\t{\n\t\tWebAudio.Route("Direct", GetComponents<AudioSource>());\n\t}\n\n'],
    [/(m_audioSource = transform\.Find\("audioSource"\)\.GetComponent<AudioSource>\(\);)(?=\s*m_audioSource\.Play\(\);\s*m_guitarManAnim)/g,
        '$1\n\t\tWebAudio.Route("Direct", GetComponentsInChildren<AudioSource>(true));'],
];

const SPEED = [
    [new RegExp(`\\bGameObject\\.Find\\("(${SINGLE_OBJECTS.join('|')})"\\)`, 'g'), 'WebApp.Find("$1")'],
    [/^\t\tGetRandomPosOnPart\(\);\n/gm, ''],
    [/^\n\tprivate void OnGUI\(\)\n\t\{\n\t\}\n/gm, ''],
    [/(\t\tm_gamepades = Input\.GetJoystickNames\(\);\n)[^]*?(?=^\t\}\n)/gm, ''],
    [/(\t{4}color\.a = m_life;\n\t{4}m_sprite\.color = color;\n\t{3}\}\n\t\t\}\n)/g, '$1\t\telse\n\t\t{\n\t\t\tenabled = false;\n\t\t}\n'],
    [/(public void BeginFade\(\)\n\t\{\n)(?=\t\tm_life = m_sprite)/g, '$1\t\tenabled = true;\n'],
    [/(private int m_maxSize;\n)(?=\n\tpublic Pool\()/g, '$1\n\tprivate int m_shown;\n'],
    [/(?<=^public class Pool\n[^]*?\t\tnext\.SetActive\(true\);\n)/gm, '\t\tm_shown++;\n'],
    [/(public void ReturnObject\(GameObject _object\)\n\t\{\n)/g, '$1\t\tCountHidden(_object);\n'],
    [/^(\t*)(?=m_listObjects\[i\]\.SetActive\(false\);)/gm, '$1CountHidden(m_listObjects[i]);\n$1'],
    [/^(\t*)(?=Object\.Destroy\(m_listObjects\[0\]\);)/gm, '$1CountHidden(m_listObjects[0]);\n$1'],
    [/(?=\tprivate void ResetObject\(GameObject _object\))/g,
        '\tprivate void CountHidden(GameObject hidden)\n\t{\n\t\tif (hidden.activeSelf)\n\t\t{\n\t\t\tm_shown--;\n\t\t}\n\t}\n\n'],
    [/(private GameObject GetNext\(\)\n\t\{\n)/g, '$1\t\tif (m_listPrefab != null && m_shown >= m_listObjects.Count)\n\t\t{\n\t\t\treturn AddObject();\n\t\t}\n'],
    [/(private List<float> m_areas = new List<float>\(\);\n)/g, '$1\n\tprivate int m_shownMode = -1;\n'],
    [/^(?=\t\tGenerateArrayForShader\(\);\n)/gm, '\t\tif (m_shownMode == GameMode.GetGameMode())\n\t\t{\n\t\t\treturn;\n\t\t}\n\t\tm_shownMode = GameMode.GetGameMode();\n'],
    [/Sprite\.Create\((texture2D), (new Rect\(0f, 0f, texture2D\.width, texture2D\.height\)), default\(Vector2\)\)/g,
        'Sprite.Create($1, $2, default(Vector2), 100f, 0u, SpriteMeshType.FullRect)'],
];

const LITE = [
    [/private const int MAX_BLOOD_TILES_BEFORE_RENDER = 2000;/g,
        'private static readonly int MAX_BLOOD_TILES_BEFORE_RENDER = WebApp.IsLite() ? 600 : 2000;\n\n\tprivate int m_lastSplashFrame = -1;'],
    [/m_decalList\.Count (>|-) 2000/g, 'm_decalList.Count $1 MAX_BLOOD_TILES_BEFORE_RENDER'],
    [/(public void SpawnBloodParticles\(Vector3 pos, float angle, int boxParticles = -1\)\n\t\{\n)/g,
        '$1\t\tif (WebApp.IsLite() && boxParticles < 0 && Time.frameCount == m_lastSplashFrame)\n\t\t{\n\t\t\treturn;\n\t\t}\n\t\tm_lastSplashFrame = Time.frameCount;\n'],
];

const RULES = [...STEAM, ...SAVES, ...MENU, ...GIFS, ...SOUND, ...SPEED, ...LITE];

const [assets] = process.argv.slice(2), used = new Map(RULES.map(rule => [rule, 0]));
for (const name of UNUSED) {
    rmSync(join(assets, name), {recursive: true});
    rmSync(join(assets, `${name}.meta`), {force: true});
}
for (const name of readdirSync(assets, {recursive: true}).filter(name => name.endsWith('.cs') && !name.includes('WebPort')).sort()) {
    const path = join(assets, name), text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
    const changed = RULES.reduce((code, rule) => {
        used.set(rule, used.get(rule) + (code.match(rule[0])?.length ?? 0));
        return code.replace(...rule);
    }, text);
    if (changed !== text) writeFileSync(path, changed);
}
used.forEach((count, [pattern]) => {
    if (!count) throw Error(`${pattern.source} no longer matches the game code`);
});
console.log(`${[...used.values()].reduce((a, b) => a + b)} changes to the game code`);
