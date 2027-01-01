using UnityEngine;
using UnityEngine.UI;

public static class WebMenu
{
	public static void AddCredits(Transform menu, Text style)
	{
		AddLine(menu, style, "Web Port Version 0", -568f);
		Text author = AddLine(menu, style, "Port by Cirsius", -600f);
		author.raycastTarget = true;
		Button button = author.gameObject.AddComponent<Button>();
		button.navigation = new Navigation { mode = Navigation.Mode.None };
		button.onClick.AddListener(() => Application.OpenURL("https://cirsius.net"));
	}

	public static void OpenGitHub() => Application.OpenURL("https://github.com/degloved-net/happy-room-web");

	private static Text AddLine(Transform menu, Text style, string words, float height)
	{
		GameObject line = new GameObject(words, typeof(RectTransform)) { layer = menu.gameObject.layer };
		line.transform.SetParent(menu, worldPositionStays: false);
		Text text = line.AddComponent<Text>();
		text.font = style.font;
		text.fontSize = 26;
		text.color = new Color(1f, 1f, 1f, 0.6f);
		text.alignment = TextAnchor.MiddleLeft;
		text.horizontalOverflow = HorizontalWrapMode.Overflow;
		text.verticalOverflow = VerticalWrapMode.Overflow;
		text.raycastTarget = false;
		text.text = words;
		RectTransform area = text.rectTransform;
		area.pivot = new Vector2(0f, 0.5f);
		area.anchoredPosition = new Vector2(-597f, height);
		area.sizeDelta = new Vector2(260f, 30f);
		return text;
	}
}
